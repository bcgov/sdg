/**
 * The route authorization matrix (SDG-761, ISRA PR.AC-4): every route core-api registers, the guard on it, the front
 * door that can reach it, and what each kind of caller gets. `route-matrix.e2e.test.ts` checks the app against it
 * and `docs/access-control.md`'s core-api table against it. A new route fails those tests until it has an entry.
 */

import { type CallerKey, type Expected, type Guard, GUARD_EXPECTATIONS } from './route-guards.js';

export { CALLER_KINDS, type CallerKey } from './route-guards.js';

/** Which forwarder passes the route on from the edge; `none`: in-cluster only. */
export type FrontDoor = 'portal-bff' | 'console-bff' | 'gateway';

export interface MatrixEntry {
  /** `METHOD /path`, with Nest's `:param` syntax, as Express registers it. */
  readonly route: string;
  readonly guard: Guard;
  /** Empty: no forwarder reaches it. */
  readonly frontDoors: readonly FrontDoor[];
}

const PERSON: readonly FrontDoor[] = ['portal-bff', 'console-bff'];
const PORTAL: readonly FrontDoor[] = ['portal-bff'];
const CONSOLE: readonly FrontDoor[] = ['console-bff'];
const GATEWAY: readonly FrontDoor[] = ['gateway'];
const NONE: readonly FrontDoor[] = [];

const entry = (route: string, guard: Guard, frontDoors: readonly FrontDoor[]): MatrixEntry => ({
  route,
  guard,
  frontDoors,
});

export const ROUTE_MATRIX: readonly MatrixEntry[] = [
  entry('GET /api/v1/shared/flags', 'OptionalShared', PERSON),
  entry('GET /api/v1/shared/hello-world', 'OptionalShared', PERSON),
  entry('GET /api/v1/shared/services', 'OptionalShared', PERSON),
  entry('GET /api/v1/shared/services/:serviceId', 'OptionalShared', PERSON),
  entry('GET /api/v1/shared/me', 'Shared', PERSON),
  entry('GET /api/v1/portal/profile', 'Portal', PORTAL),
  entry('GET /api/v1/console/feature-flags', 'Platform', CONSOLE),
  entry('POST /api/v1/console/feature-flags', 'Platform', CONSOLE),
  entry('GET /api/v1/console/feature-flags/:key', 'Platform', CONSOLE),
  entry('PATCH /api/v1/console/feature-flags/:key', 'Platform', CONSOLE),
  entry('DELETE /api/v1/console/feature-flags/:key', 'Platform', CONSOLE),
  entry('GET /api/v1/console/feature-flag-history', 'Platform', CONSOLE),
  entry('PUT /api/v1/console/feature-flags/:key/overrides/:principalId', 'Platform', CONSOLE),
  entry('DELETE /api/v1/console/feature-flags/:key/overrides/:principalId', 'Platform', CONSOLE),
  entry('GET /api/v1/console/people', 'Platform', CONSOLE),
  entry('POST /api/v1/console/people/search', 'Platform', CONSOLE),
  entry('GET /api/v1/console/people/:principalId', 'Platform', CONSOLE),
  entry('GET /api/v1/console/admins', 'Platform', CONSOLE),
  entry('PUT /api/v1/console/admins/:principalId', 'Platform', CONSOLE),
  entry('DELETE /api/v1/console/admins/:principalId', 'Platform', CONSOLE),
  entry('GET /api/v1/console/role-history', 'Platform', CONSOLE),
  entry('GET /api/v1/console/workspaces', 'Platform', CONSOLE),
  entry('POST /api/v1/console/workspaces', 'Platform', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId', 'WorkspaceView', CONSOLE),
  entry('PATCH /api/v1/console/workspaces/:workspaceId', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/archive', 'Platform', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/restore', 'Platform', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId/activity', 'Platform', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId/members', 'WorkspaceView', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/members', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/members/people', 'WorkspaceManage', CONSOLE),
  entry('PUT /api/v1/console/workspaces/:workspaceId/members/:principalId', 'WorkspaceManage', CONSOLE),
  entry('DELETE /api/v1/console/workspaces/:workspaceId/members/:principalId', 'WorkspaceManage', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId/services', 'WorkspaceView', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services', 'WorkspaceEdit', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId/services/:serviceId', 'WorkspaceView', CONSOLE),
  entry('DELETE /api/v1/console/workspaces/:workspaceId/services/:serviceId', 'WorkspaceEdit', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft', 'WorkspaceEdit', CONSOLE),
  entry('PUT /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft', 'WorkspaceEdit', CONSOLE),
  entry('DELETE /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft', 'WorkspaceEdit', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/submit', 'WorkspaceEdit', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/withdraw', 'WorkspaceEdit', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/return', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/publish', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/republish', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/unpublish', 'WorkspaceManage', CONSOLE),
  entry('POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/move', 'Platform', CONSOLE),
  entry('GET /api/v1/console/workspaces/:workspaceId/services/:serviceId/history', 'WorkspaceView', CONSOLE),
  entry(
    'GET /api/v1/console/workspaces/:workspaceId/services/:serviceId/versions/:versionId',
    'WorkspaceView',
    CONSOLE,
  ),
  // Keep last of the workspace-guarded routes: admitted, the matrix workspace's viewer, editor and admin leave it.
  entry('POST /api/v1/console/workspaces/:workspaceId/members/leave', 'WorkspaceView', CONSOLE),
  entry('GET /api/v1/console/dashboard', 'Platform', CONSOLE),
  entry('GET /api/v1/console/me/workspaces', 'Console', CONSOLE),
  entry('GET /api/v1/console/code-lists', 'Console', CONSOLE),
  entry('GET /api/v1/console/organizations', 'Console', CONSOLE),
  entry('POST /api/v1/console/organizations', 'Platform', CONSOLE),
  entry('GET /api/v1/console/organizations/:organizationId', 'Console', CONSOLE),
  entry('PATCH /api/v1/console/organizations/:organizationId', 'Platform', CONSOLE),
  entry('POST /api/v1/console/organizations/:organizationId/retire', 'Platform', CONSOLE),
  entry('POST /api/v1/console/organizations/:organizationId/restore', 'Platform', CONSOLE),
  entry('GET /api/v1/console/service-clients', 'Platform', CONSOLE),
  entry('POST /api/v1/console/service-clients', 'Platform', CONSOLE),
  entry('GET /api/v1/console/service-clients/history', 'Platform', CONSOLE),
  entry('POST /api/v1/console/service-clients/:clientId/disable', 'Platform', CONSOLE),
  entry('POST /api/v1/console/service-clients/:clientId/enable', 'Platform', CONSOLE),
  entry('DELETE /api/v1/console/service-clients/:clientId', 'Platform', CONSOLE),
  entry('POST /internal/principals/login', 'Internal', NONE),
  entry('GET /api/v1/gateway/me', 'Gateway', GATEWAY),
  entry('GET /healthz/live', 'None', NONE),
  entry('GET /healthz/ready', 'None', NONE),
];

/**
 * The workspace the workspace kinds hold their roles in (`support/workspaces.ts` seeds it). Only routes behind a
 * workspace guard are sent its id, since what they answer depends on it; every other route gets one that names nothing.
 */
export const MATRIX_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';

/** Values for path parameters: ids that don't exist, so an admitted call changes nothing. */
const PARAMS: Readonly<Record<string, string>> = {
  key: 'matrix-missing-flag',
  principalId: '00000000-0000-4000-8000-000000000000',
  clientId: 'matrix-missing-client',
  organizationId: '00000000-0000-4000-8000-000000000000',
  workspaceId: '00000000-0000-4000-8000-000000000000',
  serviceId: '00000000-0000-4000-8000-000000000000',
  versionId: '00000000-0000-4000-8000-000000000000',
};

const isWorkspaceGuard = (guard: Guard): boolean => guard.startsWith('Workspace');

export function splitRoute(route: string): { method: string; path: string } {
  const [method = '', path = ''] = route.split(' ');
  return { method, path };
}

/**
 * The route's path with every `:param` replaced by a value that names nothing, or `params`'s value for it.
 */
export function concretePath(path: string, params: Readonly<Record<string, string>> = {}): string {
  return path.replaceAll(/:(\w+)/g, (_match, name: string) => {
    const value = params[name] ?? PARAMS[name];
    if (value === undefined) throw new Error(`No test value for path parameter :${name}; add one to PARAMS`);
    return value;
  });
}

export const expectationFor = (matrixEntry: MatrixEntry, caller: CallerKey): Expected =>
  GUARD_EXPECTATIONS[matrixEntry.guard][caller];

/** The path a matrix entry is called on: `concretePath`, with the matrix workspace behind a workspace guard. */
export function entryPath(matrixEntry: MatrixEntry): string {
  const { path } = splitRoute(matrixEntry.route);
  return concretePath(path, isWorkspaceGuard(matrixEntry.guard) ? { workspaceId: MATRIX_WORKSPACE_ID } : {});
}
