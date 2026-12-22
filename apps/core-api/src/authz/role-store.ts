import {
  authzCutover,
  principalRoles,
  workspaceMembers,
  type PrincipalRole,
  type RoleState,
  type WorkspaceMember,
  type WorkspaceRole,
} from '@repo/database';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient, TupleKey } from './openfga.client.js';
import { lockFilterOf, type Transaction } from './role-locks.js';
import type { PushTarget } from './role-push.js';
import {
  CUTOVER_ROLE_NAMES,
  holderFilter,
  holdersFilter,
  isWorkspaceRole,
  memberRoleOf,
  principalIdOf,
  ROLES,
  targetObjectId,
  type GlobalRoleName,
  type RoleName,
} from './roles.js';

type Reader = Database | Transaction;

/**
 * Whether the role is read from the tables (KTD4, KTD9): always for a role that starts there, and for console admin
 * and portal user once `authz-copy` has recorded their cutover. Before then OpenFGA stays their source.
 */
export async function readsTables(db: Reader, role: RoleName): Promise<boolean> {
  const cutoverRole = CUTOVER_ROLE_NAMES.find((name) => name === role);
  if (cutoverRole === undefined) return true;
  const rows = await db
    .select({ role: authzCutover.role })
    .from(authzCutover)
    .where(eq(authzCutover.role, cutoverRole));
  return rows.length > 0;
}

/**
 * A person's saved global role: `active` (held, or access pending), `revoked` (removal pending, KTD3) or `none`.
 * `synced` is whether OpenFGA is known to match: the row's `sync` once the role reads the tables, OpenFGA's own
 * answer before then.
 */
export interface Saved {
  state: RoleState | 'none';
  synced: boolean;
}

const NONE: Saved = { state: 'none', synced: true };

export interface GlobalView {
  subject: Saved;
  /** Who holds the role now, counted for a role-scoped role (console admin): active rows, pending removals left out. */
  holders: Set<string>;
  /** OpenFGA's tuples under the lock key, when it was read (before cutover). */
  tuples: TupleKey[] | null;
}

/** The role's rows: every holder's for a role-scoped role, else the one person's. */
function globalRows(db: Reader, role: GlobalRoleName, principalId?: string): Promise<PrincipalRole[]> {
  const person = principalId === undefined ? undefined : eq(principalRoles.principalId, principalId);
  return db
    .select()
    .from(principalRoles)
    .where(and(eq(principalRoles.role, role), person));
}

/**
 * Before cutover a row is the change saved through this service and OpenFGA holds the rest, so a person's state is
 * their row, or OpenFGA's tuple when they have none; a removal that OpenFGA already shows is done.
 */
function savedOf(row: PrincipalRole | undefined, inOpenfga: boolean | null): Saved {
  if (inOpenfga === null) return row ? { state: row.state, synced: row.sync === 'synced' } : NONE;
  if (!row) return inOpenfga ? { state: 'active', synced: true } : NONE;
  const synced = (row.state === 'active') === inOpenfga;
  return row.state === 'revoked' && synced ? NONE : { state: row.state, synced };
}

/**
 * The saved state a change to a global role decides from, read under its lock (KTD4): the subject's, and for a
 * role-scoped role every holder's. Before the role's cutover OpenFGA is read too (once, no retry).
 */
export async function globalView(
  tx: Reader,
  client: AuthzClient,
  role: GlobalRoleName,
  principalId: string,
): Promise<GlobalView | 'unavailable'> {
  const roleScoped = ROLES[role].lockScope === 'role';
  const [tables, rows] = await Promise.all([
    readsTables(tx, role),
    globalRows(tx, role, roleScoped ? undefined : principalId),
  ]);
  let tuples: TupleKey[] | null = null;
  if (!tables) {
    const read = await client.read(lockFilterOf({ role, principalId }), { retry: false });
    if (read.status !== 'ok') return 'unavailable';
    tuples = read.tuples;
  }
  const inOpenfga = tuples && new Set(tuples.flatMap(({ user }) => principalIdOf(user) ?? []));
  const byPrincipal = new Map(rows.map((row) => [row.principalId, row]));
  const stateOf = (id: string): Saved => savedOf(byPrincipal.get(id), inOpenfga && inOpenfga.has(id));
  const everyone = new Set([...byPrincipal.keys(), ...(inOpenfga ?? [])]);
  const holders = new Set([...everyone].filter((id) => stateOf(id).state === 'active'));
  return { subject: stateOf(principalId), holders, tuples };
}

/** Whether the person holds console admin now, as the tables (or before cutover, OpenFGA) say (R4, R19). */
export async function holdsConsoleAdmin(
  tx: Reader,
  client: AuthzClient,
  principalId: string,
): Promise<boolean | 'unavailable'> {
  const view = await globalView(tx, client, 'console-admin', principalId);
  return view === 'unavailable' ? view : view.subject.state === 'active';
}

/** Every membership row of the workspace, pending removals included. */
export function memberRows(db: Reader, workspaceId: string): Promise<WorkspaceMember[]> {
  return db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));
}

/** Saves a global role's new state, waiting for OpenFGA (`sync = pending`). */
export async function saveGlobal(tx: Transaction, role: GlobalRoleName, principalId: string, state: RoleState) {
  await tx
    .insert(principalRoles)
    .values({ principalId, role, state, sync: 'pending' })
    .onConflictDoUpdate({ target: [principalRoles.principalId, principalRoles.role], set: { state, sync: 'pending' } });
}

/** Saves a membership's new role or removal, waiting for OpenFGA (`sync = pending`). */
export async function saveMember(
  tx: Transaction,
  {
    workspaceId,
    principalId,
    role,
    state,
  }: Pick<WorkspaceMember, 'workspaceId' | 'principalId' | 'state'> & {
    role: WorkspaceRole;
  },
) {
  await tx
    .insert(workspaceMembers)
    .values({ workspaceId, principalId, role, state, sync: 'pending' })
    .onConflictDoUpdate({
      target: [workspaceMembers.workspaceId, workspaceMembers.principalId],
      set: { role, state, sync: 'pending' },
    });
}

/**
 * Records that OpenFGA holds the pushed state (KTD3): the row it pushed is `synced`, or deleted when it was a
 * removal, since role history keeps the record. A row changed since to something else is left alone.
 */
export async function confirmPushed(db: Reader, { role, principalId, objectId, held }: PushTarget): Promise<void> {
  if (isWorkspaceRole(role)) {
    const workspaceId = targetObjectId({ role, objectId });
    const member = and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.principalId, principalId));
    if (held === null) {
      await db.delete(workspaceMembers).where(and(member, eq(workspaceMembers.state, 'revoked')));
      return;
    }
    const current = isWorkspaceRole(held) ? eq(workspaceMembers.role, memberRoleOf(held)) : undefined;
    await db
      .update(workspaceMembers)
      .set({ sync: 'synced' })
      .where(and(member, current, eq(workspaceMembers.state, 'active')));
    return;
  }
  const row = and(eq(principalRoles.principalId, principalId), eq(principalRoles.role, role));
  if (held === null) await db.delete(principalRoles).where(and(row, eq(principalRoles.state, 'revoked')));
  else
    await db
      .update(principalRoles)
      .set({ sync: 'synced' })
      .where(and(row, eq(principalRoles.state, 'active')));
}

/** The principal ids holding the role now: OpenFGA's before the role's cutover, the active rows after (KTD9). */
export async function readHolders(
  db: Database,
  client: AuthzClient,
  role: GlobalRoleName,
): Promise<{ status: 'ok'; principalIds: string[] } | { status: 'unavailable' }> {
  if (await readsTables(db, role)) {
    const rows = await globalRows(db, role);
    return { status: 'ok', principalIds: rows.filter(({ state }) => state === 'active').map((row) => row.principalId) };
  }
  const read = await client.read(holdersFilter(role));
  if (read.status !== 'ok') return read;
  return { status: 'ok', principalIds: read.tuples.flatMap(({ user }) => principalIdOf(user) ?? []) };
}

/** Whether the person holds the role now, from the same source as `readHolders`. */
export async function readHeld(
  db: Database,
  client: AuthzClient,
  role: GlobalRoleName,
  principalId: string,
): Promise<boolean | 'unavailable'> {
  if (await readsTables(db, role)) {
    const [row] = await globalRows(db, role, principalId);
    return row?.state === 'active';
  }
  const read = await client.read(holderFilter(role, principalId));
  return read.status === 'ok' ? read.tuples.length > 0 : 'unavailable';
}
