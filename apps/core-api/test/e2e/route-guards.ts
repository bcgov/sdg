/**
 * The matrix's columns (SDG-761): the kinds of caller, and what each guard answers each of them. The routes and the guard
 * on each are in `route-matrix.ts`.
 */

/**
 * The kinds of caller the matrix covers (columns of the docs' table, in order). `portal` holds portal user and `admin`
 * console admin in OpenFGA; `portalNoRole` is a resident who signed in before portal user existed and holds no role;
 * `console` is a console token holding no console role; `staff` holds console staff with `self_service` enabled for
 * them, `staffOff` console staff with it not enabled for them. Signing in grants a role (portal user;
 * console staff), so on the sign-in route `portalNoRole` and `console` are second such callers (`tokenFor`).
 * The workspace kinds are staff with `self_service` enabled, on the matrix's workspace (`MATRIX_WORKSPACE_ID`): `wsNone`
 * holds no role in it, `wsViewer`, `wsEditor` and `wsAdmin` hold that role, `wsOtherAdmin` is admin of another
 * workspace only, and `wsAdminOff` is its admin with `self_service` not enabled for them.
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
  | 'WorkspaceEdit'
  | 'WorkspaceManage'
  | 'Internal'
  | 'Gateway'
  | 'None';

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

/** The console gate, then the workspace check: only console admins and the workspace's own members pass. */
const workspaceExpectations = (viewer: Expected, editor: Expected): Readonly<Record<CallerKey, Expected>> => ({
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
  wsViewer: viewer,
  wsEditor: editor,
  wsAdmin: 'ok',
  wsOtherAdmin: 403,
  wsAdminOff: 403,
});

/**
 * What each guard answers each caller kind (`apps/core-api/src/auth/audience.guards.ts`,
 * `workspaces/workspace.guard.ts`, `registry/gateway.guard.ts`).
 */
export const GUARD_EXPECTATIONS: Readonly<Record<Guard, Readonly<Record<CallerKey, Expected>>>> = {
  // A person token on a shared route needs its own app's role: portal user, or the console gate.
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
  // The console gate: console admins, and staff with self_service enabled for them.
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
  // Console admins only: every admin route refuses staff, whatever the flag says.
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
  // refuses is a 403 from the handler, after their principal and staff role are recorded.
  // The path's workspace: its members (`can_view`), editors and up (`can_edit`), or admins; console admins always.
  WorkspaceView: workspaceExpectations('ok', 'ok'),
  WorkspaceEdit: workspaceExpectations(403, 'ok'),
  WorkspaceManage: workspaceExpectations(403, 403),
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
