import { services, serviceVersions, type Service, type ServiceStatus, type ServiceVersion } from '@repo/database';
import { and, eq, ne } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { toServiceContent } from './public-service.mapper.js';
import { missingProperties } from './service-completeness.js';
import { readVersions, type StoredVersion } from './service-content.js';
import type { ConsoleService, DisplayState, OpenState, Person, ServiceVersionView } from './services.schemas.js';

type Reader = Pick<Database, 'select'>;

/** The states of a version that is still being worked on; a service has at most one. */
export const OPEN_STATES = ['draft', 'in_review'] as const;

/** How an open version shows: a return leaves a comment on the draft until it is submitted again (R16, R21). */
export function openStateOf(open: Pick<ServiceVersion, 'state' | 'returnComment'> | null): OpenState | null {
  if (open === null) return null;
  if (open.state === 'in_review') return 'in_review';
  return open.returnComment === null ? 'draft' : 'returned';
}

/** What the service shows as: published while residents can read it, else its open version's state. */
export const displayStateOf = (status: ServiceStatus, openState: OpenState | null): DisplayState =>
  status === 'published' ? status : (openState ?? status);

/** Null for nobody (an imported draft) and for someone whose record is gone. */
export const personOf = (id: string | null, name: string | null): Person | null =>
  id === null || name === null ? null : { id, name };

function toVersionView(stored: StoredVersion): ServiceVersionView {
  const { version } = stored;
  return {
    id: version.id,
    revision: version.revision,
    state: version.state,
    returnComment: version.returnComment,
    createdBy: personOf(version.createdByPrincipalId, stored.createdByName),
    editedBy: personOf(version.editedByPrincipalId, stored.editedByName),
    createdAt: version.createdAt.toISOString(),
    updatedAt: version.updatedAt.toISOString(),
    publishedAt: version.publishedAt?.toISOString() ?? null,
    missing: missingProperties(stored),
    content: toServiceContent(stored),
  };
}

/** The service's row, or undefined when the workspace has no such service. */
export async function findService(db: Reader, workspaceId: string, serviceId: string): Promise<Service | undefined> {
  const [row] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.workspaceId, workspaceId)));
  return row;
}

/** The service with its open and its latest published version. */
export async function readConsoleService(db: Reader, service: Service): Promise<ConsoleService> {
  const versions = await readVersions(
    db,
    and(eq(serviceVersions.serviceId, service.id), ne(serviceVersions.state, 'superseded')),
  );
  const published = versions.find(({ version }) => version.id === service.publishedVersionId);
  const open = versions.find(({ version }) => OPEN_STATES.some((state) => state === version.state));
  return {
    id: service.id,
    workspaceId: service.workspaceId,
    sourceType: service.sourceType,
    status: service.status,
    state: displayStateOf(service.status, openStateOf(open?.version ?? null)),
    deletable: service.firstPublishedAt === null,
    firstPublishedAt: service.firstPublishedAt?.toISOString() ?? null,
    createdAt: service.createdAt.toISOString(),
    updatedAt: service.updatedAt.toISOString(),
    open: open ? toVersionView(open) : null,
    published: published ? toVersionView(published) : null,
  };
}

/** One of the service's versions, whatever its state, or undefined. */
export async function readVersionView(
  db: Reader,
  serviceId: string,
  versionId: string,
): Promise<ServiceVersionView | undefined> {
  const [stored] = await readVersions(
    db,
    and(eq(serviceVersions.id, versionId), eq(serviceVersions.serviceId, serviceId)),
  );
  return stored && toVersionView(stored);
}
