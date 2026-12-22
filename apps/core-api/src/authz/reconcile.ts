import { parseArgs } from 'node:util';

import { roleAssignmentEvents, type RoleAssignmentAction } from '@repo/database';
import { and, asc, desc, eq } from 'drizzle-orm';

import { errorMessage } from '../commands/entrypoint.js';
import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { roleRows } from './role-assignment-records.js';
import {
  CUTOVER_ROLE_NAMES,
  holdersFilter,
  type GlobalRoleName,
  objectOf,
  principalIdOf,
  ROLES,
  userOf,
  type RoleName,
} from './roles.js';
import { settleStalePending } from './settle-pending.js';

export const USAGE = `Usage:
  authz-reconcile
  authz-reconcile --help

Compares the roles OpenFGA holds with the role history (R16), for every role: a tuple is expected exactly when the
person's latest applied history row for that role is a grant. It never changes OpenFGA. First it settles each
pending history row older than 30 seconds from what OpenFGA holds, under the same lock a change takes, as the next
change to that person or role would: a grant or revoke whose write was never confirmed becomes applied or failed.

Prints a tab-separated table of differences (columns kind, role, principal, event, detail), only when there are
any, then one summary line per role. The kinds:
  tuple-without-grant  OpenFGA holds the tuple, but the person's latest applied history row is not a grant
  grant-without-tuple  the person's latest applied history row is a grant (the event), but OpenFGA has no tuple
  pending              a grant or revoke made in the last 30 seconds, still in flight (the event); that person is
                       not compared otherwise
A difference that is gone on a second run was a change in flight.

Exit codes: 0 no differences; 1 differences found, or OpenFGA unavailable (nothing compared for that role);
2 bad arguments.

In an OpenShift namespace, run it in a running core-api pod's core-api container:
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/authz-reconcile.js`;

export type DifferenceKind = 'tuple-without-grant' | 'grant-without-tuple' | 'pending';

export interface Difference {
  kind: DifferenceKind;
  role: RoleName;
  /** The principal id, or OpenFGA's raw user when it isn't `user:<principalId>`. */
  principal: string;
  /** The history event behind it; null for a tuple with no applied grant. */
  eventId: number | null;
  detail: string;
}

export type RoleReport =
  | { role: RoleName; status: 'ok'; settled: number; tuples: number; grants: number; differences: Difference[] }
  | { role: RoleName; status: 'unavailable' };

export interface ReconcileDeps {
  db: Database;
  client: AuthzClient;
  out: (line: string) => void;
  err: (line: string) => void;
}

interface HistoryRow {
  id: number;
  subjectPrincipalId: string;
  action: RoleAssignmentAction;
}

const columns = {
  id: roleAssignmentEvents.id,
  subjectPrincipalId: roleAssignmentEvents.subjectPrincipalId,
  action: roleAssignmentEvents.action,
};

/** The latest applied row per person for the role. */
function latestApplied(db: Database, role: RoleName): Promise<HistoryRow[]> {
  return db
    .selectDistinctOn([roleAssignmentEvents.subjectPrincipalId], columns)
    .from(roleAssignmentEvents)
    .where(and(roleRows(role), eq(roleAssignmentEvents.status, 'applied')))
    .orderBy(roleAssignmentEvents.subjectPrincipalId, desc(roleAssignmentEvents.id));
}

function pending(db: Database, role: RoleName): Promise<(HistoryRow & { createdAt: Date })[]> {
  return db
    .select({ ...columns, createdAt: roleAssignmentEvents.createdAt })
    .from(roleAssignmentEvents)
    .where(and(roleRows(role), eq(roleAssignmentEvents.status, 'pending')))
    .orderBy(asc(roleAssignmentEvents.id));
}

/**
 * Settles the role's stale pending rows from OpenFGA (as the next change to them would), then compares its tuples with
 * its history. People with a pending row still in its fresh window are reported as pending only.
 */
export async function reconcileRole(db: Database, client: AuthzClient, role: GlobalRoleName): Promise<RoleReport> {
  const settled = await settleStalePending(db, client, role);
  if (settled === 'unavailable') return { role, status: 'unavailable' };
  const [read, applied, unconfirmed] = await Promise.all([
    client.read(holdersFilter(role)),
    latestApplied(db, role),
    pending(db, role),
  ]);
  if (read.status !== 'ok') return { role, status: 'unavailable' };

  const inFlight = new Set(unconfirmed.map(({ subjectPrincipalId }) => userOf(subjectPrincipalId)));
  const held = new Set(read.tuples.map(({ user }) => user).filter((user) => !inFlight.has(user)));
  const grants = new Map(
    applied
      .filter(({ action, subjectPrincipalId }) => action === 'grant' && !inFlight.has(userOf(subjectPrincipalId)))
      .map((row) => [userOf(row.subjectPrincipalId), row]),
  );

  const differences: Difference[] = [
    ...[...held]
      .filter((user) => !grants.has(user))
      .map((user) => ({
        kind: 'tuple-without-grant' as const,
        role,
        principal: principalIdOf(user) ?? user,
        eventId: null,
        detail: 'OpenFGA holds the tuple; the latest applied history row is not a grant',
      })),
    ...[...grants.entries()]
      .filter(([user]) => !held.has(user))
      .map(([, row]) => ({
        kind: 'grant-without-tuple' as const,
        role,
        principal: row.subjectPrincipalId,
        eventId: row.id,
        detail: 'the latest applied history row is a grant; OpenFGA has no tuple',
      })),
    ...unconfirmed.map((row) => ({
      kind: 'pending' as const,
      role,
      principal: row.subjectPrincipalId,
      eventId: row.id,
      detail: `${row.action} recorded ${row.createdAt.toISOString()}, not yet confirmed by OpenFGA`,
    })),
  ];
  return { role, status: 'ok', settled, tuples: read.tuples.length, grants: grants.size, differences };
}

/** The cutover roles (console admin, portal user), compared concurrently. */
export function reconcile(db: Database, client: AuthzClient): Promise<RoleReport[]> {
  return Promise.all(CUTOVER_ROLE_NAMES.map((role) => reconcileRole(db, client, role)));
}

const label = (role: RoleName): string => `${role} (${ROLES[role].relation} on ${objectOf(role)})`;

function summary(report: RoleReport): string {
  if (report.status === 'unavailable') return `${label(report.role)}: OpenFGA unavailable, not compared`;
  const count = report.differences.length;
  let outcome = 'no differences';
  if (count === 1) outcome = '1 difference';
  else if (count > 1) outcome = `${count} differences`;
  const settled = report.settled > 0 ? `; settled ${report.settled} stale pending row(s) from OpenFGA` : '';
  return `${label(report.role)}: ${report.tuples} tuple(s) in OpenFGA, ${report.grants} applied grant(s) compared; ${outcome}${settled}`;
}

export type ReconcileArgs = { mode: 'run' } | { mode: 'help' } | { mode: 'invalid'; problem: string };

/** The command takes no arguments but `--help`. */
export function parseReconcileArgs(argv: readonly string[]): ReconcileArgs {
  try {
    const { values } = parseArgs({ args: [...argv], options: { help: { type: 'boolean', short: 'h' } }, strict: true });
    return values.help ? { mode: 'help' } : { mode: 'run' };
  } catch (error) {
    return { mode: 'invalid', problem: errorMessage(error) };
  }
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

/** Compares and prints the report; resolves to the exit code (0 clean, 1 differences or OpenFGA unavailable). */
export async function runReconcile({ db, client, out, err }: ReconcileDeps): Promise<number> {
  const reports = await reconcile(db, client);
  const differences = reports.flatMap((report) => (report.status === 'ok' ? report.differences : []));
  if (differences.length > 0) {
    out('kind\trole\tprincipal\tevent\tdetail');
    for (const { kind, role, principal, eventId, detail } of differences) {
      out([kind, role, principal, eventId ?? '', detail].join('\t'));
    }
  }
  for (const report of reports) (report.status === 'ok' ? out : err)(summary(report));
  const clean = differences.length === 0 && reports.every(({ status }) => status === 'ok');
  return clean ? 0 : 1;
}
