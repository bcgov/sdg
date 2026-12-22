import { workspaceEvents, workspaces, type SyncState, type Workspace } from '@repo/database';
import { eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { tupleKey, type AuthzClient, type TupleChanges, type TupleKey } from './openfga.client.js';
import { FRESH_PENDING_MS } from './role-assignment-records.js';
import { lockKeyOf, lockRoleChange } from './role-locks.js';
import { GLOBAL_OBJECT_ID, objectString } from './roles.js';
import { missingChanges } from './sync-target.js';

/** The relations a workspace's own tuples use: its platform link and the archived marker. */
export const WORKSPACE_TUPLE_RELATIONS = ['platform', 'archived'] as const;

export const workspaceObject = (workspaceId: string): string => objectString('workspace', workspaceId);

/** `workspace:<id>#platform@console:sdg`: platform admins administer every workspace. */
export const platformTuple = (workspaceId: string): TupleKey => ({
  user: `console:${GLOBAL_OBJECT_ID}`,
  relation: 'platform',
  object: workspaceObject(workspaceId),
});

/** `workspace:<id>#archived@user:*`: present only while the workspace is archived. */
export const archivedTuple = (workspaceId: string): TupleKey => ({
  user: 'user:*',
  relation: 'archived',
  object: workspaceObject(workspaceId),
});

/** The tuples a workspace's status calls for: always its platform link, the archived marker only while archived. */
export function workspaceTuples({ id, status }: Pick<Workspace, 'id' | 'status'>): TupleChanges {
  return status === 'archived'
    ? { writes: [platformTuple(id), archivedTuple(id)] }
    : { writes: [platformTuple(id)], deletes: [archivedTuple(id)] };
}

export const isWorkspaceTuple = ({ relation }: TupleKey): boolean =>
  (WORKSPACE_TUPLE_RELATIONS as readonly string[]).includes(relation);

export type WorkspaceSyncResult =
  | { status: 'pushed'; changes: TupleChanges }
  | { status: 'matched' | 'skipped' | 'gone' | 'refused' | 'unavailable' };

/** The workspace's lock (`core-api:workspace:<id>`): every membership change and status change takes it. */
export const workspaceLockKey = (workspaceId: string): string =>
  lockKeyOf({ role: 'workspace-admin', principalId: '', objectId: workspaceId });

/**
 * Brings a workspace's `platform` and `archived` tuples in line with `workspaces.status`, under the workspace's
 * lock, re-reading the row there. Skips a workspace changed within the fresh window. Records each tuple it changed as
 * a `sync-repaired` workspace event and marks the workspace synced. `refused`: OpenFGA refused the write (4xx), so
 * the workspace stays pending; `unavailable`: it didn't answer or confirm it.
 */
export function syncWorkspace(db: Database, client: AuthzClient, workspaceId: string): Promise<WorkspaceSyncResult> {
  return db.transaction(async (tx): Promise<WorkspaceSyncResult> => {
    await lockRoleChange(tx, workspaceLockKey(workspaceId));
    const [row] = await tx
      .select({
        id: workspaces.id,
        status: workspaces.status,
        fresh: sql<boolean>`${workspaces.updatedAt} > now() - make_interval(secs => ${FRESH_PENDING_MS / 1000})`,
      })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!row) return { status: 'gone' };
    if (row.fresh) return { status: 'skipped' };
    const read = await client.read({ object: workspaceObject(workspaceId) });
    if (read.status !== 'ok') return { status: 'unavailable' };
    const changes = missingChanges(read.tuples.filter(isWorkspaceTuple), workspaceTuples(row));
    const { writes = [], deletes = [] } = changes;
    const written = writes.length + deletes.length > 0 ? await client.write(changes) : 'applied';
    if (written === 'refused') return { status: 'refused' };
    if (written !== 'applied') return { status: 'unavailable' };
    const events = [
      ...deletes.map((tuple) => ({ before: tupleKey(tuple), after: null })),
      ...writes.map((tuple) => ({ before: null, after: tupleKey(tuple) })),
    ];
    if (events.length > 0) {
      await tx.insert(workspaceEvents).values(
        events.map((event) => ({
          workspaceId,
          kind: 'sync-repaired' as const,
          actorKind: 'system' as const,
          ...event,
        })),
      );
    }
    await tx
      .update(workspaces)
      .set({ sync: 'synced', updatedAt: sql`${workspaces.updatedAt}` })
      .where(eq(workspaces.id, workspaceId));
    return events.length > 0 ? { status: 'pushed', changes } : { status: 'matched' };
  });
}

/**
 * Pushes a workspace's `platform` and `archived` tuples after a change saved it `sync = pending` (create, archive,
 * restore): under its lock, re-reads the row and writes the tuples its status calls for, then marks it synced. When
 * OpenFGA doesn't confirm the write the row stays pending for the sync job. Answers the row's sync state.
 */
export function pushWorkspace(db: Database, client: AuthzClient, workspaceId: string): Promise<SyncState> {
  return db.transaction(async (tx): Promise<SyncState> => {
    await lockRoleChange(tx, workspaceLockKey(workspaceId));
    const [row] = await tx
      .select({ id: workspaces.id, status: workspaces.status, sync: workspaces.sync })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!row) throw new Error(`Workspace ${workspaceId} is gone`);
    if (row.sync === 'synced') return 'synced';
    if ((await client.write(workspaceTuples(row))) !== 'applied') return 'pending';
    await tx
      .update(workspaces)
      .set({ sync: 'synced', updatedAt: sql`${workspaces.updatedAt}` })
      .where(eq(workspaces.id, workspaceId));
    return 'synced';
  });
}
