import { isWorkspaceRole, type RoleName, type RoleTarget } from './roles.js';

/**
 * What a comparison of OpenFGA with the tables found (KTD7, KTD9):
 *   tuple-without-row    OpenFGA holds a role tuple with no active row behind it: a drift removal
 *   row-without-tuple    an active, synced row whose tuple OpenFGA lacks
 *   tuple-without-grant  before the role's cutover: a tuple with no row whose latest applied history row isn't a grant
 *   grant-without-tuple  before the role's cutover: no row, the latest applied history row is a grant, no tuple
 *   pending              a row (or a change in flight) waiting for OpenFGA
 *   workspace-tuple      a workspace's platform or archived tuple disagrees with its status
 */
export type FindingKind =
  | 'tuple-without-row'
  | 'row-without-tuple'
  | 'tuple-without-grant'
  | 'grant-without-tuple'
  | 'pending'
  | 'workspace-tuple';

/** The fix a finding calls for: push one person's saved role on one object, or a workspace's own tuples. */
export type Fix = { kind: 'role'; target: RoleTarget } | { kind: 'workspace'; workspaceId: string };

export interface Finding {
  kind: FindingKind;
  /** null for a workspace's own tuple. */
  role: RoleName | null;
  /** `console:sdg`, `workspace:<id>` */
  object: string;
  /** The principal id, OpenFGA's raw user when it isn't `user:<principalId>`, or empty for a workspace tuple. */
  principal: string;
  detail: string;
  /** What fixes it in a repair run; none for a finding that is only reported. */
  fix?: Fix;
}

/** One line of the comparison's summary, per global role or for the workspaces. */
export interface ScopeSummary {
  label: string;
  tuples: number;
  rows: number;
  /** Whether the tables decide (after cutover, or a role that starts there). */
  tablesDecide: boolean;
  findings: number;
}

export interface Scan {
  findings: Finding[];
  summaries: ScopeSummary[];
}

/** A drift removal: a tuple a repair would delete with no saved removal behind it, counted against `--max-removals`. */
export const isRemoval = (finding: Finding): boolean =>
  finding.kind === 'tuple-without-row' && finding.fix !== undefined;

/** One key per fix: a workspace's own tuples, or one person's role on one object (all three on a workspace). */
export function fixKey(fix: Fix): string {
  if (fix.kind === 'workspace') return `workspace:${fix.workspaceId}`;
  const { role, objectId, principalId } = fix.target;
  return `${isWorkspaceRole(role) ? 'member' : role}:${objectId ?? ''}:${principalId}`;
}

/** The fixes the findings call for, each once. */
export function fixesOf(findings: readonly Finding[]): Fix[] {
  const fixes = new Map<string, Fix>();
  for (const { fix } of findings) if (fix) fixes.set(fixKey(fix), fix);
  return [...fixes.values()];
}
