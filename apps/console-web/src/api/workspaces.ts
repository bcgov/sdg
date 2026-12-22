import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { expectShape, isCount, isNullableString, isObject, isString, oneOf } from './shapes';

export const WORKSPACE_ROLES = ['admin', 'editor', 'viewer'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

/**
 * One of the caller's active workspaces: `role` is their effective role, `admin` with `viaPlatform` when a
 * console admin acts through the platform whatever they hold, and `memberRole` is the role they hold themselves.
 */
export interface MyWorkspace {
  readonly id: string;
  readonly name: string;
  readonly role: WorkspaceRole;
  readonly viaPlatform: boolean;
  readonly memberRole: WorkspaceRole;
}

/** The shell's one query: platform admin or not, and the caller's active workspaces, by name. */
export interface MyWorkspaces {
  readonly isPlatformAdmin: boolean;
  readonly workspaces: readonly MyWorkspace[];
}

export interface WorkspacePerson {
  readonly principalId: string;
  readonly displayName: string | null;
}

/**
 * A workspace as core-api reads it. `readOnly`: archived and opened by a platform admin, so Restore is the
 * only action. `sync` is `pending` until OpenFGA matches its status.
 */
export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly status: 'active' | 'archived';
  readonly sync: 'pending' | 'synced';
  readonly readOnly: boolean;
  readonly admins: readonly WorkspacePerson[];
  readonly memberCount: number;
  readonly createdBy: WorkspacePerson;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const MY_WORKSPACES_PATH = '/api/v1/console/me/workspaces';
export const WORKSPACES_PATH = '/api/v1/console/workspaces';

/** core-api's in-place refusals on a workspace route. */
export const WORKSPACE_REFUSALS = [
  'workspace-archived',
  'workspace-not-member',
  'workspace-role-insufficient',
] as const;
export type WorkspaceRefusal = (typeof WORKSPACE_REFUSALS)[number];

const isMyWorkspace = (value: unknown): value is MyWorkspace =>
  isObject(value) &&
  isString(value['id']) &&
  isString(value['name']) &&
  oneOf(WORKSPACE_ROLES, value['role']) &&
  typeof value['viaPlatform'] === 'boolean' &&
  oneOf(WORKSPACE_ROLES, value['memberRole']);

const isMyWorkspaces = (value: unknown): value is MyWorkspaces =>
  isObject(value) &&
  typeof value['isPlatformAdmin'] === 'boolean' &&
  Array.isArray(value['workspaces']) &&
  value['workspaces'].every(isMyWorkspace);

const isPerson = (value: unknown): value is WorkspacePerson =>
  isObject(value) && isString(value['principalId']) && isNullableString(value['displayName']);

/** A workspace as core-api answers every workspace read and change. */
export const isWorkspace = (value: unknown): value is Workspace =>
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

const workspacePath = (workspaceId: string) => `${WORKSPACES_PATH}/${encodeURIComponent(workspaceId)}`;

export async function fetchMyWorkspaces(): Promise<MyWorkspaces> {
  return expectShape(await apiRequest(MY_WORKSPACES_PATH), isMyWorkspaces);
}

export async function fetchWorkspace(workspaceId: string): Promise<Workspace> {
  return expectShape(await apiRequest(workspacePath(workspaceId)), isWorkspace);
}

export async function restoreWorkspace(workspaceId: string): Promise<Workspace> {
  return expectShape(await apiRequest(`${workspacePath(workspaceId)}/restore`, { method: 'POST' }), isWorkspace);
}

/**
 * A change to a workspace's name, description or both; a blank or null description clears it. 409
 * `name-taken` for a used name.
 */
export interface WorkspaceEdit {
  readonly name?: string;
  readonly description?: string | null;
}

export async function editWorkspace(workspaceId: string, body: WorkspaceEdit): Promise<Workspace> {
  return expectShape(await apiRequest(workspacePath(workspaceId), { method: 'PATCH', body }), isWorkspace);
}

export const myWorkspacesQueryKey = ['console', 'me', 'workspaces'] as const;
export const workspaceQueryKey = (workspaceId: string) => ['console', 'workspaces', workspaceId] as const;

/**
 * The shell refetches this on every navigation, so a role change shows on the next page; the previous answer
 * stays on screen until the new one lands.
 */
export const myWorkspacesQueryOptions = queryOptions({
  queryKey: myWorkspacesQueryKey,
  queryFn: fetchMyWorkspaces,
});

export const workspaceQueryOptions = (workspaceId: string) =>
  queryOptions({ queryKey: workspaceQueryKey(workspaceId), queryFn: () => fetchWorkspace(workspaceId) });
