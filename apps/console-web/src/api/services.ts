import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { isLocalizedText, type LocalizedText } from './localized';
import { isServiceContent, type ServiceContent, type ServiceContentInput } from './service-content';
import {
  expectShape,
  isCount,
  isCursorPage,
  isNullableString,
  isNumberedPage,
  isObject,
  isString,
  oneOf,
  queryString,
} from './shapes';
import { workspaceQueryKey, WORKSPACES_PATH } from './workspaces';

/** What a service's row and page show: published wins while it is live, then what its draft is waiting for. */
export const SERVICE_STATES = ['draft', 'returned', 'in_review', 'published', 'unpublished'] as const;
export type ServiceState = (typeof SERVICE_STATES)[number];
/** Where an open draft stands. */
export type OpenState = Extract<ServiceState, 'draft' | 'returned' | 'in_review'>;
/** Whether residents can see it. */
export type ServiceStatus = 'unpublished' | 'published';

/** Someone who wrote or changed a service; `name` is null once nobody knows them. */
export interface ServicePerson {
  readonly id: string;
  readonly name: string | null;
}

/** One version's content. A draft's `revision` goes up with every save. */
export interface ServiceVersion {
  readonly id: string;
  readonly revision: number;
  readonly state: 'draft' | 'in_review' | 'published' | 'superseded';
  /** The reviewer's comment, until the draft is submitted again. */
  readonly returnComment: string | null;
  readonly createdBy: ServicePerson | null;
  readonly editedBy: ServicePerson | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
  /** The properties that must be filled in before it can be published (R8). */
  readonly missing: readonly string[];
  readonly content: ServiceContent;
}

export interface ConsoleService {
  readonly id: string;
  readonly workspaceId: string;
  readonly status: ServiceStatus;
  readonly state: ServiceState;
  /** Never published, so it can be deleted (R23). */
  readonly deletable: boolean;
  /** The draft, or the version waiting for review. */
  readonly open: ServiceVersion | null;
  /** The latest published version, kept after unpublishing. */
  readonly published: ServiceVersion | null;
}

export interface ServiceRow {
  readonly id: string;
  readonly name: LocalizedText;
  readonly state: ServiceState;
  readonly openState: OpenState | null;
  readonly updatedAt: string;
  readonly editedBy: ServicePerson | null;
}

export interface ServicePage {
  readonly items: readonly ServiceRow[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** The list's search (name), state filter, sort (`name` or `updatedAt`) and page. */
export interface ServiceListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly state?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

export const SERVICE_EVENT_KINDS = [
  'created',
  'imported',
  'draft-started',
  'submitted',
  'withdrawn',
  'returned',
  'published',
  'unpublished',
  'republished',
  'draft-discarded',
  'moved',
  'deleted',
] as const;
export type ServiceEventKind = (typeof SERVICE_EVENT_KINDS)[number];

/**
 * A step in a service's history. `author` is who last saved the version a `published` event names, `reason` a return's
 * comment, and `before` and `after` a move's workspaces, by name.
 */
export interface ServiceEvent {
  readonly id: number;
  readonly kind: ServiceEventKind;
  readonly at: string;
  readonly actor: { readonly kind: string; readonly id: string | null; readonly name: string | null };
  readonly author: ServicePerson | null;
  readonly reason: string | null;
  readonly before: string | null;
  readonly after: string | null;
  readonly versionId: string | null;
}

export interface ServiceHistoryPage {
  readonly items: readonly ServiceEvent[];
  readonly older: number | null;
  readonly newer: number | null;
}

export interface ServiceHistoryQuery {
  readonly limit: number;
  readonly before?: string;
  readonly after?: string;
}

/** The open version as someone read it. Every action on it carries both, so it can't act on content they haven't seen. */
export interface VersionRef {
  readonly versionId: string;
  readonly revision: number;
}

const isPerson = (value: unknown) => isObject(value) && isString(value['id']) && isNullableString(value['name']);
const isNullablePerson = (value: unknown) => value === null || isPerson(value);

const isVersion = (value: unknown): value is ServiceVersion =>
  isObject(value) &&
  isString(value['id']) &&
  isCount(value['revision']) &&
  oneOf(['draft', 'in_review', 'published', 'superseded'], value['state']) &&
  isNullableString(value['returnComment']) &&
  isNullablePerson(value['createdBy']) &&
  isNullablePerson(value['editedBy']) &&
  isString(value['createdAt']) &&
  isString(value['updatedAt']) &&
  isNullableString(value['publishedAt']) &&
  Array.isArray(value['missing']) &&
  value['missing'].every(isString) &&
  isServiceContent(value['content']);

const isService = (value: unknown): value is ConsoleService =>
  isObject(value) &&
  isString(value['id']) &&
  isString(value['workspaceId']) &&
  oneOf(['unpublished', 'published'], value['status']) &&
  oneOf(SERVICE_STATES, value['state']) &&
  typeof value['deletable'] === 'boolean' &&
  (value['open'] === null || isVersion(value['open'])) &&
  (value['published'] === null || isVersion(value['published']));

const isRow = (value: unknown): value is ServiceRow =>
  isObject(value) &&
  isString(value['id']) &&
  isLocalizedText(value['name']) &&
  oneOf(SERVICE_STATES, value['state']) &&
  oneOf(['draft', 'returned', 'in_review', null], value['openState']) &&
  isString(value['updatedAt']) &&
  isNullablePerson(value['editedBy']);

const isEvent = (value: unknown): value is ServiceEvent =>
  isObject(value) &&
  isCount(value['id']) &&
  oneOf(SERVICE_EVENT_KINDS, value['kind']) &&
  isString(value['at']) &&
  isObject(value['actor']) &&
  isString(value['actor']['kind']) &&
  isNullableString(value['actor']['id']) &&
  isNullableString(value['actor']['name']) &&
  isNullablePerson(value['author']) &&
  isNullableString(value['reason']) &&
  isNullableString(value['before']) &&
  isNullableString(value['after']) &&
  isNullableString(value['versionId']);

const isServicePage = (value: unknown): value is ServicePage => isNumberedPage(value, isRow);
const isHistoryPage = (value: unknown): value is ServiceHistoryPage => isCursorPage(value, isEvent);

const servicesPath = (workspaceId: string) => `${WORKSPACES_PATH}/${encodeURIComponent(workspaceId)}/services`;
const servicePath = (workspaceId: string, serviceId: string) =>
  `${servicesPath(workspaceId)}/${encodeURIComponent(serviceId)}`;

export async function listServices(workspaceId: string, query: ServiceListQuery): Promise<ServicePage> {
  const { limit, offset, q, state, sort, order } = query;
  const search = queryString({ limit, offset, q, state, sort, order });
  return expectShape(await apiRequest(`${servicesPath(workspaceId)}?${search}`), isServicePage);
}

export async function createService(workspaceId: string, name: LocalizedText): Promise<ConsoleService> {
  return expectShape(await apiRequest(servicesPath(workspaceId), { method: 'POST', body: { name } }), isService);
}

export async function fetchService(workspaceId: string, serviceId: string): Promise<ConsoleService> {
  return expectShape(await apiRequest(servicePath(workspaceId, serviceId)), isService);
}

export async function fetchServiceVersion(workspaceId: string, serviceId: string, versionId: string) {
  const path = `${servicePath(workspaceId, serviceId)}/versions/${encodeURIComponent(versionId)}`;
  return expectShape(await apiRequest(path), isVersion);
}

export async function fetchServiceHistory(workspaceId: string, serviceId: string, query: ServiceHistoryQuery) {
  const { limit, before, after } = query;
  const path = `${servicePath(workspaceId, serviceId)}/history?${queryString({ limit, before, after })}`;
  return expectShape(await apiRequest(path), isHistoryPage);
}

export async function deleteService(workspaceId: string, serviceId: string, at: VersionRef): Promise<void> {
  const { versionId, revision } = at;
  const path = `${servicePath(workspaceId, serviceId)}?${queryString({ versionId, revision })}`;
  await apiRequest(path, { method: 'DELETE' });
}

/** Replaces the draft's whole content; the answer's `open` has the revision the next save names. */
export async function saveDraft(workspaceId: string, serviceId: string, at: VersionRef, content: ServiceContentInput) {
  const path = `${servicePath(workspaceId, serviceId)}/draft`;
  return expectShape(await apiRequest(path, { method: 'PUT', body: { ...at, content } }), isService);
}

export async function discardDraft(workspaceId: string, serviceId: string, { versionId, revision }: VersionRef) {
  const path = `${servicePath(workspaceId, serviceId)}/draft?${queryString({ versionId, revision })}`;
  return expectShape(await apiRequest(path, { method: 'DELETE' }), isService);
}

/** The POST routes under a service, each answering the service as it then is. */
export type ServiceStep = 'draft' | 'submit' | 'withdraw' | 'return' | 'publish' | 'republish' | 'unpublish' | 'move';

export async function postServiceStep(workspaceId: string, serviceId: string, step: ServiceStep, body?: object) {
  const path = `${servicePath(workspaceId, serviceId)}/${step}`;
  return expectShape(await apiRequest(path, { method: 'POST', body }), isService);
}

/** Under the workspace's own key, so a change to the workspace, e.g. archiving, refreshes its services too. */
export const serviceKeys = {
  all: (workspaceId: string) => [...workspaceQueryKey(workspaceId), 'services'] as const,
  list: (workspaceId: string, query: ServiceListQuery) => [...serviceKeys.all(workspaceId), 'list', query] as const,
  detail: (workspaceId: string, serviceId: string) => [...serviceKeys.all(workspaceId), 'detail', serviceId] as const,
  history: (workspaceId: string, serviceId: string, query: ServiceHistoryQuery) =>
    [...serviceKeys.all(workspaceId), 'history', serviceId, query] as const,
  version: (workspaceId: string, serviceId: string, versionId: string) =>
    [...serviceKeys.all(workspaceId), 'version', serviceId, versionId] as const,
};

export const serviceQueryOptions = (workspaceId: string, serviceId: string) =>
  queryOptions({
    queryKey: serviceKeys.detail(workspaceId, serviceId),
    queryFn: () => fetchService(workspaceId, serviceId),
  });

export const serviceVersionQueryOptions = (workspaceId: string, serviceId: string, versionId: string) =>
  queryOptions({
    queryKey: serviceKeys.version(workspaceId, serviceId, versionId),
    queryFn: () => fetchServiceVersion(workspaceId, serviceId, versionId),
  });
