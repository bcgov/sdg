import { apiRequest } from './http';
import { isRoleEvent, type RoleEvent } from './role-history';
import {
  expectShape,
  isCount,
  isNullableString,
  isNumberedPage,
  isObject,
  isString,
  oneOf,
  queryString,
} from './shapes';
import { isWorkspace, WORKSPACES_PATH, type Workspace } from './workspaces';

// Platform › Workspaces and Dashboard: console admins only.

export const DASHBOARD_PATH = '/api/v1/console/dashboard';

const workspacePath = (workspaceId: string) => `${WORKSPACES_PATH}/${encodeURIComponent(workspaceId)}`;

export interface WorkspacePage {
  readonly items: readonly Workspace[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** The workspace list's search (name), status filter, sort (`name` or `createdAt`) and page. */
export interface WorkspaceListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly status?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

export interface NewWorkspace {
  readonly name: string;
  readonly description?: string;
  readonly firstAdminPrincipalId: string;
}

/** A create's answer: `pending` when the first admin's access is saved but OpenFGA doesn't have it yet. */
export interface CreatedWorkspace {
  readonly workspace: Workspace;
  readonly firstAdminAccess: 'applied' | 'pending';
}

export const WORKSPACE_EVENT_KINDS = [
  'created',
  'renamed',
  'description-changed',
  'archived',
  'restored',
  'sync-repaired',
] as const;
export type WorkspaceEventKind = (typeof WORKSPACE_EVENT_KINDS)[number];

/**
 * A workspace event: the value before and after, e.g. the old and new name. `reason` is the sync job's
 * (`authz-reconcile --repair`) on a `sync-repaired` event, as on the role history rows it writes, else null.
 */
export interface WorkspaceEvent {
  readonly id: number;
  readonly kind: WorkspaceEventKind;
  readonly actor: {
    readonly kind: 'principal' | 'system';
    readonly principalId: string | null;
    readonly name: string | null;
  };
  readonly before: string | null;
  readonly after: string | null;
  readonly reason: string | null;
  readonly createdAt: string;
}

/** One Activity item, a workspace event or a role change, with its opaque cursor. */
export type ActivityItem =
  | { readonly source: 'workspace'; readonly cursor: string; readonly event: WorkspaceEvent }
  | { readonly source: 'role'; readonly cursor: string; readonly event: RoleEvent };

export interface ActivityPage {
  readonly items: readonly ActivityItem[];
  readonly older: string | null;
  readonly newer: string | null;
}

export interface ActivityQuery {
  readonly limit: number;
  readonly before?: string;
  readonly after?: string;
}

/** The dashboard's counts and the latest role changes. */
export interface Dashboard {
  readonly workspaces: { readonly active: number; readonly archived: number };
  readonly consoleUsers: number;
  readonly portalUsers: number;
  readonly recentRoleChanges: readonly RoleEvent[];
}

const isWorkspaceEvent = (value: unknown): value is WorkspaceEvent =>
  isObject(value) &&
  isCount(value['id']) &&
  oneOf(WORKSPACE_EVENT_KINDS, value['kind']) &&
  isObject(value['actor']) &&
  oneOf(['principal', 'system'], value['actor']['kind']) &&
  isNullableString(value['actor']['principalId']) &&
  isNullableString(value['actor']['name']) &&
  isNullableString(value['before']) &&
  isNullableString(value['after']) &&
  isNullableString(value['reason']) &&
  isString(value['createdAt']);

const isActivityItem = (value: unknown): value is ActivityItem =>
  isObject(value) &&
  isString(value['cursor']) &&
  ((value['source'] === 'workspace' && isWorkspaceEvent(value['event'])) ||
    (value['source'] === 'role' && isRoleEvent(value['event'])));

const isActivityPage = (value: unknown): value is ActivityPage =>
  isObject(value) &&
  Array.isArray(value['items']) &&
  value['items'].every(isActivityItem) &&
  isNullableString(value['older']) &&
  isNullableString(value['newer']);

const isDashboard = (value: unknown): value is Dashboard =>
  isObject(value) &&
  isObject(value['workspaces']) &&
  isCount(value['workspaces']['active']) &&
  isCount(value['workspaces']['archived']) &&
  isCount(value['consoleUsers']) &&
  isCount(value['portalUsers']) &&
  Array.isArray(value['recentRoleChanges']) &&
  value['recentRoleChanges'].every(isRoleEvent);

const isWorkspacePage = (value: unknown): value is WorkspacePage => isNumberedPage(value, isWorkspace);
const isCreated = (value: unknown): value is CreatedWorkspace =>
  isObject(value) && isWorkspace(value['workspace']) && oneOf(['applied', 'pending'], value['firstAdminAccess']);

export async function listWorkspaces({ limit, offset, q, status, sort, order }: WorkspaceListQuery) {
  const search = queryString({ limit, offset, q, status, sort, order });
  return expectShape(await apiRequest(`${WORKSPACES_PATH}?${search}`), isWorkspacePage);
}

/** The most a numbered list answers at once. */
const MAX_PAGE = 100;

/** Every active workspace, by name, over as many pages as that takes. */
export async function fetchActiveWorkspaces(): Promise<readonly Workspace[]> {
  const page = (offset: number) =>
    listWorkspaces({ limit: MAX_PAGE, offset, status: 'active', sort: 'name', order: 'asc' });
  const first = await page(0);
  const more = Math.max(0, Math.ceil(first.total / MAX_PAGE) - 1);
  const rest = await Promise.all(Array.from({ length: more }, (_, index) => page((index + 1) * MAX_PAGE)));
  return [first, ...rest].flatMap(({ items }) => items);
}

export async function createWorkspace(body: NewWorkspace): Promise<CreatedWorkspace> {
  return expectShape(await apiRequest(WORKSPACES_PATH, { method: 'POST', body }), isCreated);
}

export async function archiveWorkspace(workspaceId: string): Promise<Workspace> {
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/archive`, { method: 'POST' }), isWorkspace);
}

export async function fetchActivity(workspaceId: string, { limit, before, after }: ActivityQuery) {
  const search = queryString({ limit, before, after });
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/activity?${search}`), isActivityPage);
}

export async function fetchDashboard(): Promise<Dashboard> {
  return expectShape(await apiRequest(DASHBOARD_PATH), isDashboard);
}
