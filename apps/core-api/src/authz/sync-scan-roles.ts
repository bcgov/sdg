import { principalRoles, roleAssignmentEvents, type PrincipalRole } from '@repo/database';
import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { roleRows } from './role-assignment-records.js';
import { readsTables } from './role-store.js';
import { holdersFilter, objectOf, principalIdOf, ROLES, userOf, type GlobalRoleName, type RoleName } from './roles.js';
import type { Finding, ScopeSummary } from './sync-findings.js';

/** The latest applied history row's action per person for the role. */
async function latestApplied(db: Database, role: RoleName): Promise<Map<string, 'grant' | 'revoke'>> {
  const rows = await db
    .selectDistinctOn([roleAssignmentEvents.subjectPrincipalId], {
      principalId: roleAssignmentEvents.subjectPrincipalId,
      action: roleAssignmentEvents.action,
    })
    .from(roleAssignmentEvents)
    .where(and(roleRows(role), eq(roleAssignmentEvents.status, 'applied')))
    .orderBy(roleAssignmentEvents.subjectPrincipalId, desc(roleAssignmentEvents.id));
  return new Map(rows.map(({ principalId, action }) => [principalId, action]));
}

/** The people with a pending history row of the role: changes in flight (stale ones were settled first). */
async function inFlight(db: Database, role: RoleName): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ principalId: roleAssignmentEvents.subjectPrincipalId })
    .from(roleAssignmentEvents)
    .where(and(roleRows(role), eq(roleAssignmentEvents.status, 'pending')));
  return new Set(rows.map(({ principalId }) => principalId));
}

interface RoleState {
  role: GlobalRoleName;
  tablesDecide: boolean;
  rows: PrincipalRole[];
  /** OpenFGA's holders, as raw users. */
  held: string[];
  waiting: Set<string>;
  history: Map<string, 'grant' | 'revoke'> | null;
}

/** Findings for the role's tuples that no active row explains. */
function strayTuples({ role, tablesDecide, rows, held, waiting, history }: RoleState): Finding[] {
  const object = objectOf(role);
  const rowFor = new Set(
    rows.filter((row) => row.state === 'active' || row.sync === 'pending').map((row) => row.principalId),
  );
  return held.flatMap((user): Finding[] => {
    const principal = principalIdOf(user);
    if (principal !== null && (rowFor.has(principal) || waiting.has(principal))) return [];
    if (tablesDecide) {
      const fix = principal === null ? undefined : { kind: 'role' as const, target: { role, principalId: principal } };
      const detail = 'OpenFGA holds the tuple; no active row';
      return [
        { kind: 'tuple-without-row', role, object, principal: principal ?? user, detail, ...(fix ? { fix } : {}) },
      ];
    }
    if (principal !== null && history?.get(principal) === 'grant') return [];
    const detail =
      'OpenFGA holds the tuple; the latest applied history row is not a grant (not removed before cutover)';
    return [{ kind: 'tuple-without-grant', role, object, principal: principal ?? user, detail }];
  });
}

/** Findings for the role's rows that OpenFGA doesn't show, and for its pending rows. */
function unheldRows({ role, rows, held, waiting }: RoleState): Finding[] {
  const object = objectOf(role);
  const users = new Set(held);
  return rows.flatMap((row): Finding[] => {
    const { principalId: principal, state, sync } = row;
    if (sync === 'pending' || waiting.has(principal)) {
      return [{ kind: 'pending', role, object, principal, detail: `${state} row waiting for OpenFGA` }];
    }
    if (state !== 'active' || users.has(userOf(principal))) return [];
    const fix = { kind: 'role' as const, target: { role, principalId: principal } };
    return [{ kind: 'row-without-tuple', role, object, principal, detail: 'active row; OpenFGA has no tuple', fix }];
  });
}

/** Before cutover: people with no row whose latest applied history row is a grant, but no tuple (reported only). */
function lostGrants({ role, rows, held, history }: RoleState): Finding[] {
  if (history === null) return [];
  const object = objectOf(role);
  const covered = new Set([...rows.map(({ principalId }) => userOf(principalId)), ...held]);
  return [...history.entries()]
    .filter(([principal, action]) => action === 'grant' && !covered.has(userOf(principal)))
    .map(([principal]) => ({
      kind: 'grant-without-tuple' as const,
      role,
      object,
      principal,
      detail: 'the latest applied history row is a grant; OpenFGA has no tuple (not added before cutover)',
    }));
}

/**
 * Compares one global role's tuples with its rows (KTD7). After its cutover (or for a role that starts in the tables)
 * a tuple with no active row is drift to remove; before, OpenFGA still decides, so such a tuple is compared with the
 * role history as before the tables and only reported (KTD9).
 */
export async function scanRole(
  db: Database,
  client: AuthzClient,
  role: GlobalRoleName,
): Promise<{ findings: Finding[]; summary: ScopeSummary } | 'unavailable'> {
  const [tablesDecide, rows, read, waiting] = await Promise.all([
    readsTables(db, role),
    db.select().from(principalRoles).where(eq(principalRoles.role, role)),
    client.read(holdersFilter(role)),
    inFlight(db, role),
  ]);
  if (read.status !== 'ok') return 'unavailable';
  const history = tablesDecide ? null : await latestApplied(db, role);
  const state: RoleState = { role, tablesDecide, rows, held: read.tuples.map(({ user }) => user), waiting, history };
  const findings = [...strayTuples(state), ...unheldRows(state), ...lostGrants(state)];
  const label = `${role} (${ROLES[role].relation} on ${objectOf(role)})`;
  return {
    findings,
    summary: { label, tuples: read.tuples.length, rows: rows.length, tablesDecide, findings: findings.length },
  };
}
