import { apiRequest } from './http';
import { expectShape, isCursorPage, isObject, isString, queryString } from './shapes';

export interface ServiceClient {
  readonly clientId: string;
  readonly displayName: string;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const SERVICE_CLIENT_ACTIONS = ['added', 'disabled', 'enabled', 'removed'] as const;
export type ServiceClientAction = (typeof SERVICE_CLIENT_ACTIONS)[number];
/** SERVICE_CLIENT_ACTIONS widened, so `includes` accepts an unchecked value. */
const KNOWN_ACTIONS: readonly unknown[] = SERVICE_CLIENT_ACTIONS;

/** One registry change; `actor.name` is the administrator's display name when they made it. */
export interface ServiceClientEvent {
  readonly id: number;
  readonly clientId: string;
  readonly action: ServiceClientAction;
  readonly actor: { readonly principalId: string; readonly name: string };
  readonly createdAt: string;
}

/** A cursor page of a client's history, newest first: `older` and `newer` are the next pages' cursors, or null. */
export interface HistoryPage {
  readonly items: readonly ServiceClientEvent[];
  readonly older: number | null;
  readonly newer: number | null;
}

/** One client id's history, registered or not; at most one of `before` and `after`, each an event id. */
export interface HistoryQuery {
  readonly clientId: string;
  readonly limit: number;
  readonly before?: string | undefined;
  readonly after?: string | undefined;
}

export interface NewServiceClient {
  readonly clientId: string;
  readonly displayName: string;
}

export const SERVICE_CLIENTS_PATH = '/api/v1/console/service-clients';

function isServiceClient(value: unknown): value is ServiceClient {
  return (
    isObject(value) &&
    isString(value['clientId']) &&
    isString(value['displayName']) &&
    typeof value['enabled'] === 'boolean' &&
    isString(value['createdAt']) &&
    isString(value['updatedAt'])
  );
}

function isEvent(value: unknown): value is ServiceClientEvent {
  if (!isObject(value) || !isObject(value['actor'])) return false;
  const { actor } = value;
  return (
    typeof value['id'] === 'number' &&
    isString(value['clientId']) &&
    KNOWN_ACTIONS.includes(value['action']) &&
    isString(actor['principalId']) &&
    isString(actor['name']) &&
    isString(value['createdAt'])
  );
}

const isHistoryPage = (value: unknown): value is HistoryPage => isCursorPage(value, isEvent);

const isServiceClientList = (value: unknown): value is ServiceClient[] =>
  Array.isArray(value) && value.every(isServiceClient);

const clientPath = (clientId: string) => `${SERVICE_CLIENTS_PATH}/${encodeURIComponent(clientId)}`;

export async function listServiceClients(): Promise<ServiceClient[]> {
  return expectShape(await apiRequest(SERVICE_CLIENTS_PATH), isServiceClientList);
}

export async function fetchHistory({ clientId, limit, before, after }: HistoryQuery): Promise<HistoryPage> {
  const search = queryString({ clientId, limit, before, after });
  return expectShape(await apiRequest(`${SERVICE_CLIENTS_PATH}/history?${search}`), isHistoryPage);
}

export async function addServiceClient(client: NewServiceClient): Promise<ServiceClient> {
  return expectShape(await apiRequest(SERVICE_CLIENTS_PATH, { method: 'POST', body: client }), isServiceClient);
}

export async function setServiceClientEnabled(clientId: string, enabled: boolean): Promise<ServiceClient> {
  const path = `${clientPath(clientId)}/${enabled ? 'enable' : 'disable'}`;
  return expectShape(await apiRequest(path, { method: 'POST' }), isServiceClient);
}

export async function removeServiceClient(clientId: string): Promise<void> {
  await apiRequest(clientPath(clientId), { method: 'DELETE' });
}
