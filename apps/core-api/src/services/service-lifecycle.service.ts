import { Injectable, NotFoundException } from '@nestjs/common';
import {
  services,
  serviceVersions,
  workspaces,
  type LocalizedText,
  type Service,
  type ServiceStatus,
} from '@repo/database';
import { eq, inArray } from 'drizzle-orm';

import type { Transaction } from '../authz/role-locks.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import type { WorkspaceActor } from '../workspaces/workspace-events.js';
import {
  changeService,
  conflict,
  findOpenVersion,
  requireDraft,
  requireInReview,
  requireOpenVersion,
} from './service-changes.js';
import { requireComplete } from './service-completeness.js';
import type { StoredVersion } from './service-content.js';
import { recordServiceEvent, type ServiceEventSubject } from './service-events.js';
import type { ConsoleService, OpenVersion, ReturnBody } from './services.schemas.js';

const subjectOf = ({ version }: StoredVersion): ServiceEventSubject => ({
  serviceId: version.serviceId,
  versionId: version.id,
  name: version.name,
});

/** The name of the latest published version. */
async function publishedName(tx: Transaction, { id, publishedVersionId }: Service): Promise<LocalizedText> {
  if (publishedVersionId === null) throw new Error(`The service ${id} has no published version`);
  const [version] = await tx
    .select({ name: serviceVersions.name })
    .from(serviceVersions)
    .where(eq(serviceVersions.id, publishedVersionId));
  if (!version) throw new Error(`The published version ${publishedVersionId} is gone`);
  return version.name;
}

/** Freezes the open version as the one residents read, in place of the one before it (KTD1). */
export async function publishVersion(
  tx: Transaction,
  service: Pick<Service, 'id' | 'publishedVersionId' | 'firstPublishedAt'>,
  versionId: string,
): Promise<void> {
  const publishedAt = new Date();
  // First, because a service can have only one version in `published`.
  if (service.publishedVersionId !== null) {
    await tx
      .update(serviceVersions)
      .set({ state: 'superseded' })
      .where(eq(serviceVersions.id, service.publishedVersionId));
  }
  await tx
    .update(serviceVersions)
    .set({ state: 'published', publishedAt, returnComment: null })
    .where(eq(serviceVersions.id, versionId));
  await tx
    .update(services)
    .set({
      status: 'published',
      publishedVersionId: versionId,
      firstPublishedAt: service.firstPublishedAt ?? publishedAt,
    })
    .where(eq(services.id, service.id));
}

/** The names of the workspaces a service moves between, refusing a destination that isn't active (R26). */
async function moveNames(tx: Transaction, from: string, to: string): Promise<{ before: string; after: string }> {
  const rows = await tx
    .select()
    .from(workspaces)
    .where(inArray(workspaces.id, [from, to]));
  const source = rows.find(({ id }) => id === from);
  const destination = rows.find(({ id }) => id === to);
  if (!source || !destination) throw new NotFoundException('No such workspace');
  if (destination.status === 'archived') throw conflict('destination-archived');
  return { before: source.name, after: destination.name };
}

/**
 * A service's way through review to the portal and off it again, and its move to another workspace (R16 to R20, R26).
 * Every step is recorded in the service's history in the same transaction.
 */
@Injectable()
export class ServiceLifecycleService {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  /** Sends a complete draft for review, which clears the comment of an earlier return. */
  submit(workspaceId: string, serviceId: string, at: OpenVersion, actor: WorkspaceActor): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx) => {
      const draft = await requireDraft(tx, serviceId, at);
      requireComplete(draft);
      await tx
        .update(serviceVersions)
        .set({ state: 'in_review', returnComment: null })
        .where(eq(serviceVersions.id, draft.version.id));
      await recordServiceEvent(tx, 'submitted', subjectOf(draft), actor);
    });
  }

  /** Takes a submitted version back, so that it can be edited (R18). */
  withdraw(workspaceId: string, serviceId: string, at: OpenVersion, actor: WorkspaceActor): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx) => {
      const submitted = await requireInReview(tx, serviceId, at);
      await tx.update(serviceVersions).set({ state: 'draft' }).where(eq(serviceVersions.id, submitted.version.id));
      await recordServiceEvent(tx, 'withdrawn', subjectOf(submitted), actor);
    });
  }

  /** Sends a submitted version back to its editors with a comment (R16). */
  return(
    workspaceId: string,
    serviceId: string,
    { comment, ...at }: ReturnBody,
    actor: WorkspaceActor,
  ): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx) => {
      const submitted = await requireInReview(tx, serviceId, at);
      await tx
        .update(serviceVersions)
        .set({ state: 'draft', returnComment: comment })
        .where(eq(serviceVersions.id, submitted.version.id));
      await recordServiceEvent(tx, 'returned', subjectOf(submitted), actor, { reason: comment });
    });
  }

  /** Publishes the open version, submitted or not (R16, R17). The history names who last saved it (R22). */
  publish(workspaceId: string, serviceId: string, at: OpenVersion, actor: WorkspaceActor): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx, service) => {
      const open = await requireOpenVersion(tx, serviceId, at);
      requireComplete(open);
      await publishVersion(tx, service, open.version.id);
      await recordServiceEvent(tx, 'published', subjectOf(open), actor, {
        authorPrincipalId: open.version.editedByPrincipalId,
        authorName: open.editedByName,
      });
    });
  }

  /**
   * Takes the service off the portal, or puts its latest published version back (R20). An open draft stays as it is.
   * Asking for the status it already has changes and records nothing.
   */
  setStatus(
    workspaceId: string,
    serviceId: string,
    status: ServiceStatus,
    actor: WorkspaceActor,
  ): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx, service) => {
      if (service.status === status) return 'unchanged';
      const versionId = service.publishedVersionId;
      if (versionId === null) throw conflict('not-publishable');
      await tx.update(services).set({ status }).where(eq(services.id, serviceId));
      const kind = status === 'published' ? 'republished' : 'unpublished';
      const name = await publishedName(tx, service);
      return recordServiceEvent(tx, kind, { serviceId, versionId, name }, actor);
    });
  }

  /**
   * Moves the service, with its versions and history, to another active workspace (R26). Moving it to the one it is in
   * changes and records nothing.
   */
  move(workspaceId: string, serviceId: string, destinationId: string, actor: WorkspaceActor): Promise<ConsoleService> {
    const move = async (tx: Transaction, service: Service) => {
      if (destinationId === workspaceId) return 'unchanged';
      const names = await moveNames(tx, workspaceId, destinationId);
      const open = await findOpenVersion(tx, serviceId);
      const name = open?.version.name ?? (await publishedName(tx, service));
      await tx.update(services).set({ workspaceId: destinationId }).where(eq(services.id, serviceId));
      return recordServiceEvent(tx, 'moved', { serviceId, versionId: null, name }, actor, names);
    };
    return changeService(this.db, workspaceId, serviceId, move, [workspaceId, destinationId]);
  }
}
