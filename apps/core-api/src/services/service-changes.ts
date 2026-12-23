import { ConflictException, NotFoundException } from '@nestjs/common';
import { services, serviceVersions, workspaces, type Service } from '@repo/database';
import { and, eq, inArray } from 'drizzle-orm';

import { lockRoleChange, type Transaction } from '../authz/role-locks.js';
import { workspaceLockKey } from '../authz/sync-workspace.js';
import type { Database } from '../database/database.module.js';
import { refuse } from '../workspaces/workspace.guard.js';
import { readVersions, type StoredVersion } from './service-content.js';
import { findService, OPEN_STATES, readConsoleService } from './service-views.js';
import type { ConsoleService, OpenVersion } from './services.schemas.js';

/** The 409 reasons of a refused change to a service. */
const SERVICE_CONFLICTS = {
  'destination-archived': 'That workspace is archived, so the service can’t move there',
  'draft-changed': 'This draft has changed since you opened it',
  'draft-exists': 'This service already has a draft',
  'not-publishable': 'This service has no published version to put back on the portal',
  'only-draft': 'This service has never been published, so delete it instead of its draft',
  'service-in-review': 'This service is in review; withdraw it to change it',
  'service-not-in-review': 'This service isn’t in review',
  'service-was-published': 'A service that has been published can’t be deleted',
} as const;

export const conflict = (reason: keyof typeof SERVICE_CONFLICTS) =>
  new ConflictException({ statusCode: 409, error: 'Conflict', message: SERVICE_CONFLICTS[reason], reason });

/** The same answer for a service in another workspace as for one that doesn't exist (KTD9). */
export const noSuchService = () => new NotFoundException('No such service');

/**
 * Runs a change under the workspace's lock, which archiving also takes, after checking there that the workspace is
 * still active (KTD10). A move passes both workspaces as `locked`; their locks are taken in id order, so that two
 * opposite moves can't each wait for the other.
 */
export function changeInWorkspace<T>(
  db: Database,
  workspaceId: string,
  change: (tx: Transaction) => Promise<T>,
  locked: readonly string[] = [workspaceId],
): Promise<T> {
  return db.transaction(async (tx) => {
    // By code unit, not locale, so that every process takes them in the same order.
    for (const id of locked.toSorted((a, b) => (a < b ? -1 : 1))) {
      // oxlint-disable-next-line no-await-in-loop -- each lock is taken before waiting for the next.
      await lockRoleChange(tx, workspaceLockKey(id));
    }
    const [workspace] = await tx
      .select({ status: workspaces.status })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (!workspace) throw new NotFoundException('No such workspace');
    if (workspace.status === 'archived') throw refuse('workspace-archived');
    return change(tx);
  });
}

/**
 * Changes one of the workspace's services under the lock, and answers it as it is then. Reading it back before the
 * lock is released keeps the next person's save out of the answer: its revision would let the caller overwrite that save.
 * A change that finds nothing to do answers `unchanged`, which leaves the time of the last change as it was.
 */
export function changeService(
  db: Database,
  workspaceId: string,
  serviceId: string,
  change: (tx: Transaction, service: Service) => Promise<void | 'unchanged'>,
  locked?: readonly string[],
): Promise<ConsoleService> {
  const changeAndRead = async (tx: Transaction) => {
    const service = await findService(tx, workspaceId, serviceId);
    if (!service) throw noSuchService();
    if ((await change(tx, service)) === 'unchanged') return readConsoleService(tx, service);
    const [changed] = await tx
      .update(services)
      .set({ updatedAt: new Date() })
      .where(eq(services.id, serviceId))
      .returning();
    if (!changed) throw new Error(`The service ${serviceId} is gone`);
    return readConsoleService(tx, changed);
  };
  return changeInWorkspace(db, workspaceId, changeAndRead, locked);
}

/** The service's draft or submitted version, if it has one. */
export async function findOpenVersion(tx: Transaction, serviceId: string): Promise<StoredVersion | undefined> {
  const [open] = await readVersions(
    tx,
    and(eq(serviceVersions.serviceId, serviceId), inArray(serviceVersions.state, OPEN_STATES)),
  );
  return open;
}

/** The open version, when it is still the one, at the revision, that the caller read (R34, KTD8). */
export async function requireOpenVersion(
  tx: Transaction,
  serviceId: string,
  { versionId, revision }: OpenVersion,
): Promise<StoredVersion> {
  const open = await findOpenVersion(tx, serviceId);
  if (open?.version.id !== versionId || open.version.revision !== revision) throw conflict('draft-changed');
  return open;
}

/** `requireOpenVersion`, refusing one that was submitted (R18). */
export async function requireDraft(tx: Transaction, serviceId: string, at: OpenVersion): Promise<StoredVersion> {
  const open = await requireOpenVersion(tx, serviceId, at);
  if (open.version.state === 'in_review') throw conflict('service-in-review');
  return open;
}

/** `requireOpenVersion`, refusing one that isn't waiting for review (R16, R18). */
export async function requireInReview(tx: Transaction, serviceId: string, at: OpenVersion): Promise<StoredVersion> {
  const open = await requireOpenVersion(tx, serviceId, at);
  if (open.version.state !== 'in_review') throw conflict('service-not-in-review');
  return open;
}
