import { apiRequest } from './http';
import { ACTOR_KINDS, type ActorKind } from './role-history';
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
import { WORKSPACE_ROLES, WORKSPACES_PATH, type Workspace, type WorkspaceRole } from './workspaces';

// Platform › Workspaces and Dashboard (R26, R28, R33, KTD17): console admins only.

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

/** A create's answer: `pending` when the first admin's access is saved but OpenFGA doesn't have it yet (R4). */
export interface CreatedWorkspace {
  readonly workspace: Workspace;
  readonly firstAdminAccess: 'applied' | 'pending';
}

export interface WorkspaceEdit {
  readonly name?: string;
  readonly description?: string | null;
}

/**
 * A role change as the dashboard and Activity show it (R22, R28). Unlike the Role History page's `RoleEvent`, `role`
 * is any role core-api names (workspace roles and console staff included), and a workspace role carries its workspace.
 */
export interface PlatformRoleEvent {
  readonly id: number;
  readonly role: string | null;
  readonly relation: string;
  readonly object: string;
  readonly action: 'grant' | 'revoke';
  readonly status: 'applied' | 'unconfirmed';
  readonly subject: { readonly principalId: string; readonly name: string | null };
  readonly workspace: { readonly id: string; readonly name: string | null } | null;
  readonly actor: { readonly kind: ActorKind; readonly principalId: string | null; readonly name: string | null };
  readonly reason: string | null;
  readonly createdAt: string;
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

/** A workspace event (R16): the value before and after, e.g. the old and new name. */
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
  readonly createdAt: string;
}

/** One Activity item, a workspace event or a role change, with its opaque cursor (R28). */
export type ActivityItem =
  | { readonly source: 'workspace'; readonly cursor: string; readonly event: WorkspaceEvent }
  | { readonly source: 'role'; readonly cursor: string; readonly event: PlatformRoleEvent };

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

/** R33's counts and the latest role changes. */
export interface Dashboard {
  readonly workspaces: { readonly active: number; readonly archived: number };
  readonly consoleUsers: number;
  readonly recentRoleChanges: readonly PlatformRoleEvent[];
}

/** A member as the platform detail lists them, read only (KTD21); `pending` per KTD3. */
export interface WorkspaceMember {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly role: WorkspaceRole;
  readonly pending: 'access' | 'removal' | null;
}

export interface MemberPage {
  readonly items: readonly WorkspaceMember[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export interface MemberListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

const isPerson = (value: unknown) =>
  isObject(value) && isString(value['principalId']) && isNullableString(value['displayName']);

const isWorkspace = (value: unknown): value is Workspace =>
  isObject(value) &&
  isString(value['id']) &&
  isString(value['name']) &&
  isNullableString(value['description']) &&
  oneOf(['active', 'archived'], value['status']) &&
  oneOf(['pending', 'synced'], value['sync']) &&
  typeof value['readOnly'] === 'boolean' &&
  Array.isArray(value['admins']) &&
  value['admins'].every(isPerson) &&
  isCount(value['memberCount']) &&
  isPerson(value['createdBy']) &&
  isString(value['createdAt']) &&
  isString(value['updatedAt']);

const isNamed = (value: unknown, idKey: string) =>
  isObject(value) && isString(value[idKey]) && isNullableString(value['name']);

const isRoleEvent = (value: unknown): value is PlatformRoleEvent =>
  isObject(value) &&
  isCount(value['id']) &&
  isNullableString(value['role']) &&
  isString(value['relation']) &&
  isString(value['object']) &&
  oneOf(['grant', 'revoke'], value['action']) &&
  oneOf(['applied', 'unconfirmed'], value['status']) &&
  isNamed(value['subject'], 'principalId') &&
  (value['workspace'] === null || isNamed(value['workspace'], 'id')) &&
  isObject(value['actor']) &&
  oneOf(ACTOR_KINDS, value['actor']['kind']) &&
  isNullableString(value['actor']['principalId']) &&
  isNullableString(value['actor']['name']) &&
  isNullableString(value['reason']) &&
  isString(value['createdAt']);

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
  Array.isArray(value['recentRoleChanges']) &&
  value['recentRoleChanges'].every(isRoleEvent);

const isMember = (value: unknown): value is WorkspaceMember =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  oneOf(WORKSPACE_ROLES, value['role']) &&
  (value['pending'] === null || oneOf(['access', 'removal'], value['pending']));

const isWorkspacePage = (value: unknown): value is WorkspacePage => isNumberedPage(value, isWorkspace);
const isMemberPage = (value: unknown): value is MemberPage => isNumberedPage(value, isMember);
const isCreated = (value: unknown): value is CreatedWorkspace =>
  isObject(value) && isWorkspace(value['workspace']) && oneOf(['applied', 'pending'], value['firstAdminAccess']);

export async function listWorkspaces({ limit, offset, q, status, sort, order }: WorkspaceListQuery) {
  const search = queryString({ limit, offset, q, status, sort, order });
  return expectShape(await apiRequest(`${WORKSPACES_PATH}?${search}`), isWorkspacePage);
}

export async function createWorkspace(body: NewWorkspace): Promise<CreatedWorkspace> {
  return expectShape(await apiRequest(WORKSPACES_PATH, { method: 'POST', body }), isCreated);
}

export async function editWorkspace(workspaceId: string, body: WorkspaceEdit): Promise<Workspace> {
  return expectShape(await apiRequest(workspacePath(workspaceId), { method: 'PATCH', body }), isWorkspace);
}

export async function archiveWorkspace(workspaceId: string): Promise<Workspace> {
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/archive`, { method: 'POST' }), isWorkspace);
}

export async function fetchActivity(workspaceId: string, { limit, before, after }: ActivityQuery) {
  const search = queryString({ limit, before, after });
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/activity?${search}`), isActivityPage);
}

export async function listMembers(workspaceId: string, { limit, offset, q, sort, order }: MemberListQuery) {
  const search = queryString({ limit, offset, q, sort, order });
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/members?${search}`), isMemberPage);
}

export async function fetchDashboard(): Promise<Dashboard> {
  return expectShape(await apiRequest(DASHBOARD_PATH), isDashboard);
}
