import { workspaceEvents, type WorkspaceEvent, type WorkspaceEventKind } from '@repo/database';

import type { Transaction } from '../authz/role-locks.js';
import { SYNC_REASON } from '../authz/sync-history.js';
import type { WorkspaceEventView } from './workspaces.schemas.js';

/** The signed-in person making a workspace change, with a snapshot of their name. */
export interface WorkspaceActor {
  principalId: string;
  name: string;
}

/** One change to record: its kind and the value before and after (null where there is none). */
export interface WorkspaceChange {
  kind: Exclude<WorkspaceEventKind, 'sync-repaired'>;
  before: string | null;
  after: string | null;
}

/** Records the changes a person made to a workspace, in order, in the transaction that made them. */
export async function recordWorkspaceEvents(
  tx: Transaction,
  workspaceId: string,
  actor: WorkspaceActor,
  changes: readonly WorkspaceChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await tx.insert(workspaceEvents).values(
    changes.map((change) => ({
      workspaceId,
      ...change,
      actorKind: 'principal' as const,
      actorPrincipalId: actor.principalId,
      actorName: actor.name,
    })),
  );
}

/** The changes an edit makes: a rename and a description change, each only when the value differs. */
export function editChanges(
  current: { name: string; description: string | null },
  next: { name?: string; description?: string | null },
): WorkspaceChange[] {
  const changes: WorkspaceChange[] = [];
  if (next.name !== undefined && next.name !== current.name) {
    changes.push({ kind: 'renamed', before: current.name, after: next.name });
  }
  if (next.description !== undefined && next.description !== current.description) {
    changes.push({ kind: 'description-changed', before: current.description, after: next.description });
  }
  return changes;
}

/**
 * An event's API view. Only the sync job records `sync-repaired`, so its view carries the sync job's reason, as the
 * history rows it writes do: one rule tells the sync job's changes apart in every list.
 */
export function toWorkspaceEventView(event: WorkspaceEvent): WorkspaceEventView {
  return {
    id: event.id,
    kind: event.kind,
    actor: { kind: event.actorKind, principalId: event.actorPrincipalId, name: event.actorName },
    before: event.before,
    after: event.after,
    reason: event.kind === 'sync-repaired' ? SYNC_REASON : null,
    createdAt: event.createdAt.toISOString(),
  };
}
