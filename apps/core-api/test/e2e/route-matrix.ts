/**
 * The route authorization matrix (SDG-761, ISRA PR.AC-4): every route core-api registers, the guard on it, the front
 * door that can reach it, and what each kind of caller gets. `route-matrix.e2e.test.ts` checks the app against it
 * and `docs/access-control.md`'s core-api table against it. A new route fails those tests until it has an entry.
 */

/**
 * The kinds of caller the matrix covers (columns of the docs' table, in order). `portal` holds portal user and `admin`
 * console admin in OpenFGA; `portalNoRole` is a resident who signed in before portal user existed and holds no role;
 * `console` is a console token holding no console role; `staff` holds console staff with `self_service` enabled for
 * them, `staffOff` console staff with it not enabled for them (R10). Signing in grants a role (portal user, R11;
 * console staff, R9), so on the sign-in route `portalNoRole` and `console` are second such callers (`tokenFor`).
 * The workspace kinds are staff with `self_service` enabled, on the matrix's workspace (`MATRIX_WORKSPACE_ID`): `wsNone`
 * holds no role in it, `wsViewer`, `wsEditor` and `wsAdmin` hold that role, `wsOtherAdmin` is admin of another
 * workspace only, and `wsAdminOff` is its admin with `self_service` not enabled for them (R18, AE1).
 */
export const CALLER_KINDS = [
  'anon',
  'portal',
  'portalNoRole',
  'console',
  'staff',
  'staffOff',
  'admin',
  'sa',
  'saOff',
  'wsNone',
  'wsViewer',
  'wsEditor',
  'wsAdmin',
  'wsOtherAdmin',
  'wsAdminOff',
] as const;
export type CallerKey = (typeof CALLER_KINDS)[number];

/** `ok`: the guard admits the caller (the handler then answers); 401 or 403: refused before the handler. */
export type Expected = 'ok' | 401 | 403;

export type Guard =
  | 'OptionalShared'
  | 'Shared'
  | 'Portal'
  | 'Console'
  | 'Platform'
  | 'WorkspaceView'
  | 'WorkspaceManage'
  | 'Internal'
  | 'Gateway'
  | 'None';

/** Which forwarder passes the route on from the edge; `none`: in-cluster only. */
export type FrontDoor = 'portal-bff' | 'console-bff' | 'gateway';

export interface MatrixEntry {
  /** `METHOD /path`, with Nest's `:param` syntax, as Express registers it. */
  readonly route: string;
  readonly guard: Guard;
  /** Empty: no forwarder reaches it. */
  readonly frontDoors: readonly FrontDoor[];
}

type BaseCallerKey = Exclude<CallerKey, `ws${string}`>;

/** A guard that doesn't look at a workspace answers the workspace kinds as staff, `wsAdminOff` as `staffOff`. */
const outsideWorkspaces = (
  expected: Readonly<Record<BaseCallerKey, Expected>>,
): Readonly<Record<CallerKey, Expected>> => ({
  ...expected,
  wsNone: expected.staff,
  wsViewer: expected.staff,
  wsEditor: expected.staff,
  wsAdmin: expected.staff,
  wsOtherAdmin: expected.staff,
  wsAdminOff: expected.staffOff,
});

/** The console gate, then the workspace check (KTD13): only console admins and the workspace's own members pass. */
const workspaceExpectations = (viewers: Expected): Readonly<Record<CallerKey, Expected>> => ({
  anon: 401,
  portal: 403,
  portalNoRole: 403,
  console: 403,
  staff: 403,
  staffOff: 403,
  admin: 'ok',
  sa: 403,
  saOff: 403,
  wsNone: 403,
  wsViewer: viewers,
  wsEditor: viewers,
  wsAdmin: 'ok',
  wsOtherAdmin: 403,
  wsAdminOff: 403,
});

/**
 * What each guard answers each caller kind (`apps/core-api/src/auth/audience.guards.ts`,
 * `workspaces/workspace.guard.ts`, `registry/gateway.guard.ts`).
 */
export const GUARD_EXPECTATIONS: Readonly<Record<Guard, Readonly<Record<CallerKey, Expected>>>> = {
  // A person token on a shared route needs its own app's role (KTD9): portal user, or the console gate (KTD12).
  OptionalShared: outsideWorkspaces({
    anon: 'ok',
    portal: 'ok',
    portalNoRole: 401,
    console: 403,
    staff: 'ok',
    staffOff: 403,
    admin: 'ok',
    sa: 403,
    saOff: 403,
  }),
  Shared: outsideWorkspaces({
    anon: 401,
    portal: 'ok',
    portalNoRole: 401,
    console: 403,
    staff: 'ok',
    staffOff: 403,
    admin: 'ok',
    sa: 403,
    saOff: 403,
  }),
  Portal: outsideWorkspaces({
    anon: 401,
    portal: 'ok',
    portalNoRole: 401,
    console: 403,
    staff: 403,
    staffOff: 403,
    admin: 403,
    sa: 403,
    saOff: 403,
  }),
  // The console gate: console admins, and staff with self_service enabled for them (KTD12).
  Console: outsideWorkspaces({
    anon: 401,
    portal: 403,
    portalNoRole: 403,
    console: 403,
    staff: 'ok',
    staffOff: 403,
    admin: 'ok',
    sa: 403,
    saOff: 403,
  }),
  // Console admins only (R11): every admin route refuses staff, whatever the flag says.
  Platform: outsideWorkspaces({
    anon: 401,
    portal: 403,
    portalNoRole: 403,
    console: 403,
    staff: 403,
    staffOff: 403,
    admin: 'ok',
    sa: 403,
    saOff: 403,
  }),
  // Sign-in grants portal user, or console staff and then applies the console gate, so a console user the gate
  // refuses is a 403 from the handler, after their principal and staff role are recorded (KTD15).
  // Members of the workspace in the path (`can_view`), or its active admins (`can_manage`); console admins always.
  WorkspaceView: workspaceExpectations('ok'),
  WorkspaceManage: workspaceExpectations(403),
  Internal: outsideWorkspaces({
    anon: 401,
    portal: 'ok',
    portalNoRole: 'ok',
    console: 403,
    staff: 'ok',
    staffOff: 403,
    admin: 'ok',
    sa: 403,
    saOff: 403,
  }),
  Gateway: outsideWorkspaces({
    anon: 401,
    portal: 403,
    portalNoRole: 403,
    console: 403,
    staff: 403,
    staffOff: 403,
    admin: 403,
    sa: 'ok',
    saOff: 403,
  }),
  None: outsideWorkspaces({
    anon: 'ok',
    portal: 'ok',
    portalNoRole: 'ok',
    console: 'ok',
    staff: 'ok',
    staffOff: 'ok',
    admin: 'ok',
    sa: 'ok',
    saOff: 'ok',
  }),
};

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
  // Keep last of the workspace-guarded routes: admitted, the matrix workspace's viewer, editor and admin leave it.
  entry('POST /api/v1/console/workspaces/:workspaceId/members/leave', 'WorkspaceView', CONSOLE),
  entry('GET /api/v1/console/dashboard', 'Platform', CONSOLE),
  entry('GET /api/v1/console/me/workspaces', 'Console', CONSOLE),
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
  workspaceId: '00000000-0000-4000-8000-000000000000',
};

const isWorkspaceGuard = (guard: Guard): boolean => guard === 'WorkspaceView' || guard === 'WorkspaceManage';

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
