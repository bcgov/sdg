import { Injectable, NotFoundException } from '@nestjs/common';
import { services, serviceVersions, type NewServiceVersion } from '@repo/database';
import { eq } from 'drizzle-orm';

import type { Transaction } from '../authz/role-locks.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import type { WorkspaceActor } from '../workspaces/workspace-events.js';
import { toContentColumns, toServiceParts } from './public-service.mapper.js';
import {
  changeInWorkspace,
  changeService,
  conflict,
  findOpenVersion,
  noSuchService,
  requireDraft,
} from './service-changes.js';
import { checkReferences } from './service-content-rules.js';
import { insertParts, readVersions, replaceParts } from './service-content.js';
import type { ServiceContentBody } from './service-content.schemas.js';
import { recordServiceEvent } from './service-events.js';
import { readServiceHistory } from './service-history.query.js';
import { listServices } from './service-list.query.js';
import { findService, readConsoleService, readVersionView } from './service-views.js';
import type {
  ConsoleService,
  CreateServiceBody,
  OpenVersion,
  ServiceHistoryPage,
  ServiceHistoryQuery,
  ServiceListQuery,
  ServicePage,
  ServiceVersionView,
} from './services.schemas.js';

/** Starts a draft written by the actor: its id. */
async function insertDraft(
  tx: Transaction,
  draft: Pick<NewServiceVersion, 'serviceId' | 'name'> & Partial<NewServiceVersion>,
  actor: WorkspaceActor,
): Promise<string> {
  const [row] = await tx
    .insert(serviceVersions)
    .values({ ...draft, createdByPrincipalId: actor.principalId, editedByPrincipalId: actor.principalId })
    .returning({ id: serviceVersions.id });
  if (!row) throw new Error('Inserting the draft returned nothing');
  return row.id;
}

/**
 * A workspace's services and their drafts: list, read with their history, create, delete, and start, save and discard a draft (R15, R19,
 * R23). Every step but a save is recorded in the service's history in the same transaction.
 */
@Injectable()
export class ServiceDraftsService {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  list(workspaceId: string, query: ServiceListQuery): Promise<ServicePage> {
    return listServices(this.db, workspaceId, query);
  }

  async detail(workspaceId: string, serviceId: string): Promise<ConsoleService> {
    const service = await findService(this.db, workspaceId, serviceId);
    if (!service) throw noSuchService();
    return readConsoleService(this.db, service);
  }

  async version(workspaceId: string, serviceId: string, versionId: string): Promise<ServiceVersionView> {
    const [service, version] = await Promise.all([
      findService(this.db, workspaceId, serviceId),
      readVersionView(this.db, serviceId, versionId),
    ]);
    if (!service) throw noSuchService();
    if (!version) throw new NotFoundException('No such version');
    return version;
  }

  /** The service's steps, those taken in an earlier workspace included (R22, R26). */
  async history(workspaceId: string, serviceId: string, query: ServiceHistoryQuery): Promise<ServiceHistoryPage> {
    if (!(await findService(this.db, workspaceId, serviceId))) throw noSuchService();
    return readServiceHistory(this.db, serviceId, query);
  }

  /** Creates a service with a draft that holds only its name. */
  create(workspaceId: string, { name }: CreateServiceBody, actor: WorkspaceActor): Promise<ConsoleService> {
    return changeInWorkspace(this.db, workspaceId, async (tx) => {
      const [service] = await tx.insert(services).values({ workspaceId }).returning();
      if (!service) throw new Error('Inserting the service returned nothing');
      const versionId = await insertDraft(tx, { serviceId: service.id, name }, actor);
      await recordServiceEvent(tx, 'created', { serviceId: service.id, versionId, name }, actor);
      return readConsoleService(tx, service);
    });
  }

  /** Deletes a service that was never published, with its versions; its history stays (R23). */
  delete(workspaceId: string, serviceId: string, actor: WorkspaceActor): Promise<void> {
    return changeInWorkspace(this.db, workspaceId, async (tx) => {
      const service = await findService(tx, workspaceId, serviceId);
      if (!service) throw noSuchService();
      if (service.firstPublishedAt !== null) throw conflict('service-was-published');
      const open = await findOpenVersion(tx, serviceId);
      if (!open) throw new Error(`The service ${serviceId} was never published and has no open version`);
      await tx.delete(services).where(eq(services.id, serviceId));
      await recordServiceEvent(tx, 'deleted', { serviceId, versionId: null, name: open.version.name }, actor);
    });
  }

  /** Starts a draft from the latest published version, whether or not residents can see it now (R19). */
  startDraft(workspaceId: string, serviceId: string, actor: WorkspaceActor): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx, { publishedVersionId }) => {
      if (await findOpenVersion(tx, serviceId)) throw conflict('draft-exists');
      if (publishedVersionId === null) throw new Error(`The service ${serviceId} has no version to start from`);
      const [source] = await readVersions(tx, eq(serviceVersions.id, publishedVersionId));
      if (!source) throw new Error(`The published version ${publishedVersionId} is gone`);
      const { name, description, processingTime, eligibilityAnswer, documentsAnswer, costAnswer } = source.version;
      const content = { name, description, processingTime, eligibilityAnswer, documentsAnswer, costAnswer };
      const versionId = await insertDraft(tx, { serviceId, ...content }, actor);
      await insertParts(tx, versionId, source.parts);
      await recordServiceEvent(tx, 'draft-started', { serviceId, versionId, name }, actor);
    });
  }

  /** Replaces the draft's whole content, unless it changed since the caller read it (R34). */
  saveDraft(
    workspaceId: string,
    serviceId: string,
    at: OpenVersion,
    content: ServiceContentBody,
    actor: WorkspaceActor,
  ): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx) => {
      const draft = await requireDraft(tx, serviceId, at);
      await checkReferences(tx, draft, content);
      await tx
        .update(serviceVersions)
        .set({
          ...toContentColumns(content),
          revision: draft.version.revision + 1,
          editedByPrincipalId: actor.principalId,
        })
        .where(eq(serviceVersions.id, at.versionId));
      await replaceParts(tx, at.versionId, toServiceParts(content));
    });
  }

  /** Discards the draft of a service that has a published version, which is left as it is (R23). */
  discardDraft(
    workspaceId: string,
    serviceId: string,
    at: OpenVersion,
    actor: WorkspaceActor,
  ): Promise<ConsoleService> {
    return changeService(this.db, workspaceId, serviceId, async (tx, service) => {
      const { version } = await requireDraft(tx, serviceId, at);
      if (service.publishedVersionId === null) throw conflict('only-draft');
      await tx.delete(serviceVersions).where(eq(serviceVersions.id, version.id));
      const subject = { serviceId, versionId: version.id, name: version.name };
      await recordServiceEvent(tx, 'draft-discarded', subject, actor);
    });
  }
}
