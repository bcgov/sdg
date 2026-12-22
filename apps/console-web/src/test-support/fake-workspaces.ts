import type { MyWorkspace, MyWorkspaces, Workspace, WorkspaceRole } from '../api/workspaces';

export const HOUSING = { id: '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f', name: 'Housing Supports' };
export const GRANTS = { id: '8a7e4d2f-3b5c-4d9e-8f1a-2b3c4d5e6f7a', name: 'Small Business Grants' };
export const PARKS = { id: '9b8f5e3a-4c6d-4e0f-9a2b-3c4d5e6f7a8b', name: 'Parks Permits' };

const AT = '2026-11-01T17:00:00.000Z';
const ME = '/api/v1/console/me/workspaces';
const WORKSPACE = /^\/api\/v1\/console\/workspaces\/([^/]+)(?:\/(restore))?$/;

/** One of the caller's workspaces as `console/me/workspaces` lists it, as a member holding `role`. */
export function mine(workspace: { id: string; name: string }, role: WorkspaceRole): MyWorkspace {
  return { ...workspace, role, viaPlatform: false, memberRole: role };
}

/** The same, for a console admin: core-api answers `admin` via the platform whatever they hold (R19). */
export function minePlatform(workspace: { id: string; name: string }, memberRole: WorkspaceRole): MyWorkspace {
  return { ...workspace, role: 'admin', viaPlatform: true, memberRole };
}

/** A workspace as `GET /console/workspaces/:id` reads it; archived ones read read-only, as a platform admin sees. */
export function workspaceRead(workspace: { id: string; name: string }, overrides: Partial<Workspace> = {}): Workspace {
  const archived = overrides.status === 'archived';
  return {
    ...workspace,
    description: null,
    status: 'active',
    sync: 'synced',
    readOnly: archived,
    admins: [],
    memberCount: 1,
    createdBy: { principalId: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', displayName: 'Ada Lovelace' },
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  };
}

/** The workspace routes' state in the fake console-api: the caller's list, and what each workspace read answers. */
export interface WorkspaceState {
  myWorkspaces: MyWorkspaces;
  workspaces: Workspace[];
}

const notFound = (message: string) => Response.json({ statusCode: 404, message, error: 'Not Found' }, { status: 404 });

/**
 * core-api's `console/me/workspaces`, the workspace read and Restore. A workspace not in `workspaces` is a 404;
 * a refusal (`workspace-archived`, …) is the test's `refuseNext`.
 */
export function workspaceRoute(state: WorkspaceState, method: string, pathname: string): Response | undefined {
  if (pathname === ME && method === 'GET') return Response.json(state.myWorkspaces);
  const match = WORKSPACE.exec(pathname);
  if (!match) return undefined;
  const id = decodeURIComponent(match[1]!);
  const found = state.workspaces.find((workspace) => workspace.id === id);
  if (!found) return notFound(`No workspace ${id}`);
  if (method === 'GET' && !match[2]) return Response.json(found);
  if (method !== 'POST' || match[2] !== 'restore') return undefined;
  const restored: Workspace = { ...found, status: 'active', readOnly: false, sync: 'pending' };
  state.workspaces = state.workspaces.map((workspace) => (workspace.id === id ? restored : workspace));
  return Response.json(restored);
}
