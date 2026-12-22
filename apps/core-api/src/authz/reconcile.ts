import { parseArgs } from 'node:util';

import { errorMessage } from '../commands/entrypoint.js';
import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { settleStalePending } from './settle-pending.js';
import type { Finding, Scan, ScopeSummary } from './sync-findings.js';
import { repair, type RepairOptions, type RepairReport } from './sync-repair.js';
import { scanAll } from './sync-scan.js';

/** The most drift removals a repair applies without `--force`. */
export const DEFAULT_MAX_REMOVALS = 10;

export const USAGE = `Usage:
  authz-reconcile
  authz-reconcile --repair [--max-removals <n>] [--force]
  authz-reconcile --repair --pending-only
  authz-reconcile --help

Compares the roles OpenFGA holds with SDG's tables (principal_roles, workspace_members, workspaces) for every role
and workspace (KTD7). First it settles each pending role-history row older than 30 seconds from what OpenFGA holds,
under the same lock a change takes. Console admin and portal user are compared with the tables once authz-copy has
recorded their cutover; before then OpenFGA decides them, and their tuples are compared with the role history.

Without --repair it never changes OpenFGA. It prints a tab-separated table of differences (columns kind, role,
object, principal, detail), only when there are any, then one summary line per role and one for the workspaces:
  tuple-without-row    OpenFGA holds a role tuple with no active row behind it
  row-without-tuple    an active row whose tuple OpenFGA lacks
  tuple-without-grant  before cutover: a tuple whose latest applied history row is not a grant
  grant-without-tuple  before cutover: no row and no tuple, but the latest applied history row is a grant
  pending              a row still waiting for OpenFGA, or a change made in the last 30 seconds
  workspace-tuple      a workspace's platform or archived tuple disagrees with its status

--repair is the sync job (the core-api chart's two CronJobs). Under each change's lock it re-reads the row and pushes it:
every pending row first (removals before grants), then every difference above, recording each tuple it changes in
the role history (actor system) or as a workspace's sync-repaired event. Before a role's cutover it removes none of
its tuples. A run with more drift removals than --max-removals (default ${DEFAULT_MAX_REMOVALS}) makes none of them unless --force,
still pushes pending rows, and exits 1. A console admin tuple is added only when the person's latest console-admin
history row is a grant (KTD10). It prints one tab-separated line per item (outcome first) and ends with one JSON
summary line. --pending-only stops after the pending rows: it reads no role's or workspace's tuples in full and
fixes no drift (the summary's drift fields stay 0). The chart runs it every 5 minutes and the full repair hourly.

Exit codes: without --repair, 0 no differences and 1 differences or OpenFGA unavailable; with --repair, 0 the run
completed (repaired, skipped and reported items included) and 1 OpenFGA unavailable or removals held back; 2 bad
arguments.

In an OpenShift namespace, run it in a running core-api pod's core-api container:
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/authz-reconcile.js`;

export interface ReconcileDeps {
  db: Database;
  client: AuthzClient;
  out: (line: string) => void;
  err: (line: string) => void;
}

export type ReconcileArgs =
  | { mode: 'run'; repair: RepairOptions | null }
  | { mode: 'help' }
  | { mode: 'invalid'; problem: string };

const options = {
  help: { type: 'boolean', short: 'h' },
  repair: { type: 'boolean' },
  force: { type: 'boolean' },
  'max-removals': { type: 'string' },
  'pending-only': { type: 'boolean' },
} as const;

/**
 * Reads `--help`, or `--repair` with its `--max-removals` (a whole number, 0 or more) and `--force`, or with
 * `--pending-only` (which fixes no drift, so takes neither).
 */
export function parseReconcileArgs(argv: readonly string[]): ReconcileArgs {
  let values;
  try {
    ({ values } = parseArgs({ args: [...argv], options, strict: true }));
  } catch (error) {
    return { mode: 'invalid', problem: errorMessage(error) };
  }
  if (values.help) return { mode: 'help' };
  const max = values['max-removals'];
  const pendingOnly = values['pending-only'] ?? false;
  if (!values.repair) {
    if (values.force || max !== undefined || pendingOnly)
      return { mode: 'invalid', problem: '--force, --max-removals and --pending-only need --repair' };
    return { mode: 'run', repair: null };
  }
  if (pendingOnly && (values.force || max !== undefined)) {
    return { mode: 'invalid', problem: '--pending-only fixes no drift: drop --force and --max-removals' };
  }
  if (max !== undefined && !/^\d+$/.test(max)) {
    return { mode: 'invalid', problem: `--max-removals must be a whole number, not '${max}'` };
  }
  const maxRemovals = max === undefined ? DEFAULT_MAX_REMOVALS : Number(max);
  return { mode: 'run', repair: { force: values.force ?? false, maxRemovals, pendingOnly } };
}

/** Prints the usage, to stdout for `--help` (exit 0), to stderr after an argument error (exit 2). */
export function answerArgs(
  args: Exclude<ReconcileArgs, { mode: 'run' }>,
  { out, err }: Pick<ReconcileDeps, 'out' | 'err'>,
): number {
  if (args.mode === 'help') {
    out(USAGE);
    return 0;
  }
  err(`authz-reconcile: ${args.problem}\n\n${USAGE}`);
  return 2;
}

const row = ({ kind, role, object, principal, detail }: Omit<Finding, 'fix'>): string =>
  [kind, role ?? '', object, principal, detail].join('\t');

function summaryLine({ label, tuples, rows, tablesDecide, findings }: ScopeSummary): string {
  let outcome = 'no differences';
  if (findings === 1) outcome = '1 difference';
  else if (findings > 1) outcome = `${findings} differences`;
  const source = tablesDecide ? 'the tables decide' : 'before cutover: OpenFGA decides';
  return `${label}: ${tuples} tuple(s) in OpenFGA, ${rows} row(s) (${source}); ${outcome}`;
}

/** Read-only: settle stale history, compare and print; 0 clean, 1 differences or OpenFGA unavailable. */
async function compare({ db, client, out, err }: ReconcileDeps): Promise<number> {
  const settled = await settleStalePending(db, client);
  const scan: Scan | 'unavailable' = settled === 'unavailable' ? 'unavailable' : await scanAll(db, client);
  if (scan === 'unavailable' || settled === 'unavailable') {
    err('authz-reconcile: OpenFGA unavailable, nothing compared');
    return 1;
  }
  if (scan.findings.length > 0) {
    out('kind\trole\tobject\tprincipal\tdetail');
    for (const finding of scan.findings) out(row(finding));
  }
  if (settled > 0) out(`settled ${settled} stale pending history row(s) from OpenFGA`);
  for (const summary of scan.summaries) out(summaryLine(summary));
  return scan.findings.length === 0 ? 0 : 1;
}

/** The repair's items and its one structured summary line, at error level when it exits 1. */
function printRepair({ lines, summary, exitCode }: RepairReport, { out, err }: ReconcileDeps): void {
  if (lines.length > 0) out('outcome\tkind\trole\tobject\tprincipal\tdetail');
  for (const { outcome, ...finding } of lines) out(`${outcome}\t${row(finding)}`);
  const level = exitCode === 0 ? 'info' : 'error';
  let msg = 'authz sync completed';
  if (summary.openfgaUnavailable) msg = 'authz sync stopped: OpenFGA unavailable';
  else if (summary.removalsRefused > 0)
    msg = 'authz sync held back drift removals over the threshold; rerun with --force';
  (exitCode === 0 ? out : err)(JSON.stringify({ level, msg, ...summary }));
}

/** Runs the comparison, or the repair with `repairOptions`; resolves to the exit code. */
export async function runReconcile(deps: ReconcileDeps, repairOptions: RepairOptions | null = null): Promise<number> {
  if (repairOptions === null) return compare(deps);
  const report = await repair(deps.db, deps.client, repairOptions);
  printRepair(report, deps);
  return report.exitCode;
}
