import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { settleStalePending } from './settle-pending.js';
import { fixesOf, fixKey, isRemoval, type Finding, type Fix } from './sync-findings.js';
import { pendingItems } from './sync-pending.js';
import { scanAll } from './sync-scan.js';
import { syncRole, type SyncPolicy } from './sync-target.js';
import { syncWorkspace } from './sync-workspace.js';

export interface RepairOptions {
  /** Apply drift removals even past `maxRemovals`. */
  force: boolean;
  /** The most drift removals a run applies without `force`. */
  maxRemovals: number;
  /** Settle stale history and push pending rows only: no drift scan (the 5-minute job; the hourly one scans). */
  pendingOnly?: boolean;
}

/** What happened to one item: written or found already in OpenFGA, left for later, refused, or only reported. */
export type RepairOutcome = 'pushed' | 'matched' | 'skipped' | 'refused' | 'not-removed' | 'reported' | 'unavailable';

export interface RepairLine {
  outcome: RepairOutcome;
  kind: Finding['kind'];
  role: Finding['role'];
  object: string;
  principal: string;
  detail: string;
}

export interface RepairSummary {
  settledHistory: number;
  pendingFound: number;
  pushed: number;
  skipped: number;
  refused: number;
  oldestPendingAgeSeconds: number | null;
  driftFound: number;
  driftFixed: number;
  removalsRefused: number;
  openfgaUnavailable: boolean;
}

export interface RepairReport {
  lines: RepairLine[];
  summary: RepairSummary;
  /** 0: the run completed; 1: OpenFGA unavailable or the removal threshold tripped. */
  exitCode: 0 | 1;
}

async function apply(db: Database, client: AuthzClient, fix: Fix, policy: SyncPolicy): Promise<RepairOutcome> {
  const result =
    fix.kind === 'workspace'
      ? await syncWorkspace(db, client, fix.workspaceId)
      : await syncRole(db, client, fix.target, policy);
  if (result.status === 'gone' || result.status === 'not-cut-over') return 'skipped';
  return result.status;
}

const emptySummary = (): RepairSummary => ({
  settledHistory: 0,
  pendingFound: 0,
  pushed: 0,
  skipped: 0,
  refused: 0,
  oldestPendingAgeSeconds: null,
  driftFound: 0,
  driftFixed: 0,
  removalsRefused: 0,
  openfgaUnavailable: false,
});

/** Step 2: every pending row, removals first; stops at the first OpenFGA failure. */
async function pushPending(db: Database, client: AuthzClient, report: RepairReport): Promise<boolean> {
  const items = await pendingItems(db);
  const { summary } = report;
  summary.pendingFound = items.length;
  const oldest = Math.min(...items.map(({ updatedAt }) => updatedAt.getTime()));
  summary.oldestPendingAgeSeconds = items.length ? Math.round((Date.now() - oldest) / 1000) : null;
  for (const { fix, role, object, principal, detail } of items) {
    // oxlint-disable-next-line no-await-in-loop -- one lock at a time, removals first, as a change takes them.
    const outcome = await apply(db, client, fix, { removals: true });
    report.lines.push({ outcome, kind: 'pending', role, object, principal, detail });
    if (outcome === 'unavailable') return false;
    if (outcome === 'pushed' || outcome === 'matched') summary.pushed += 1;
    else if (outcome === 'refused') summary.refused += 1;
    else summary.skipped += 1;
  }
  return true;
}

/** Applies each fix in turn: its outcome by `fixKey`, or null at the first OpenFGA failure. */
async function applyFixes(
  db: Database,
  client: AuthzClient,
  fixes: readonly Fix[],
  policy: SyncPolicy,
  summary: RepairSummary,
): Promise<Map<string, RepairOutcome> | null> {
  const outcomes = new Map<string, RepairOutcome>();
  for (const fix of fixes) {
    // oxlint-disable-next-line no-await-in-loop -- one lock at a time, as a change takes them.
    const outcome = await apply(db, client, fix, policy);
    outcomes.set(fixKey(fix), outcome);
    if (outcome === 'unavailable') return null;
    if (outcome === 'refused') summary.refused += 1;
  }
  return outcomes;
}

/** Step 3: compare, then fix the drift, holding removals back past the threshold unless forced. */
async function fixDrift(
  db: Database,
  client: AuthzClient,
  options: RepairOptions,
  report: RepairReport,
): Promise<boolean> {
  const scan = await scanAll(db, client);
  if (scan === 'unavailable') return false;
  const drift = scan.findings.filter(({ kind }) => kind !== 'pending');
  const removals = drift.filter(isRemoval).length;
  const held = !options.force && removals > options.maxRemovals;
  const { summary } = report;
  summary.driftFound = drift.length;
  summary.removalsRefused = held ? removals : 0;
  const outcomes = await applyFixes(db, client, fixesOf(drift), { removals: !held }, summary);
  if (outcomes === null) return false;
  for (const { fix, ...finding } of drift) {
    let outcome: RepairOutcome = fix ? (outcomes.get(fixKey(fix)) ?? 'skipped') : 'reported';
    if (held && fix && isRemoval({ ...finding, fix })) outcome = 'not-removed';
    if (outcome === 'pushed' || outcome === 'matched') summary.driftFixed += 1;
    report.lines.push({ outcome, ...finding });
  }
  return true;
}

/**
 * The sync jobs (`authz-reconcile --repair`): settle stale pending history from OpenFGA, push every pending row
 * (removals first), then compare OpenFGA with the tables and fix the drift. Before a role's cutover its drift removals
 * are reported, not made; after, more than `maxRemovals` are held back unless forced, and the run exits 1. With
 * `pendingOnly` it stops after the pending rows: the drift fields stay 0.
 */
export async function repair(db: Database, client: AuthzClient, options: RepairOptions): Promise<RepairReport> {
  const report: RepairReport = { lines: [], summary: emptySummary(), exitCode: 0 };
  const settled = await settleStalePending(db, client);
  let completed = settled !== 'unavailable';
  if (settled !== 'unavailable') report.summary.settledHistory = settled;
  completed = completed && (await pushPending(db, client, report));
  if (!options.pendingOnly) completed = completed && (await fixDrift(db, client, options, report));
  report.summary.openfgaUnavailable = !completed;
  report.exitCode = completed && report.summary.removalsRefused === 0 ? 0 : 1;
  return report;
}
