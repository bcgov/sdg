import type { TupleFilter, TupleKey } from './openfga.client.js';

/** What one role is in OpenFGA, and how the role-assignment protocol treats it (KTD4, KTD8, KTD11). */
export interface RoleDefinition {
  /** The role relation grants write (`admin` on `console:sdg`). */
  relation: string;
  objectType: string;
  /**
   * Where the object id comes from: the fixed `sdg` for a global role, or null for a workspace role, whose id each call
   * supplies (`workspace:<workspaceId>`).
   */
  objectId: string | null;
  /**
   * The advisory-lock scope (KTD8, KTD5): `role` serializes every change to the role on its object (needed to count its
   * holders), `tuple` only changes to one person's tuple, and `object` every change to any role on the object (one
   * lock per workspace, covering its three relations).
   */
  lockScope: 'role' | 'tuple' | 'object';
  /** Only principals who have signed in to the console may be granted it (R7, R14, R20). */
  consoleOnly: boolean;
  /** The role always keeps a holder: revoking the last one, or your own, is refused (R8, KTD11). */
  keepsHolder: boolean;
}

/** The object id of every global role: `console:sdg`, `portal:sdg`. */
export const GLOBAL_OBJECT_ID = 'sdg';

/** The workspace roles (R17): one per person per workspace, on `workspace:<workspaceId>`. */
export const WORKSPACE_ROLE_NAMES = ['workspace-admin', 'workspace-editor', 'workspace-viewer'] as const;
export type WorkspaceRoleName = (typeof WORKSPACE_ROLE_NAMES)[number];

/** Every role SDG holds (R1): the global roles, then the workspace roles. */
export const ROLE_NAMES = ['console-admin', 'console-staff', 'portal-user', ...WORKSPACE_ROLE_NAMES] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

/**
 * The roles copied from OpenFGA at cutover (KTD9): until their copy is recorded, OpenFGA stays their source, and the
 * code that reads holders or compares history (`rolesOf`, `reconcile`) covers only these.
 */
export const CUTOVER_ROLE_NAMES = ['console-admin', 'portal-user'] as const satisfies readonly RoleName[];

/** The object id a role's helpers take: required for a workspace role, none for a global one. */
export type ObjectIdArgs<R extends RoleName> = R extends WorkspaceRoleName ? [objectId: string] : [];

const workspaceRole = (relation: string, keepsHolder: boolean) =>
  ({ relation, objectType: 'workspace', objectId: null, lockScope: 'object', consoleOnly: true, keepsHolder }) as const;

/** Each role's definition: exactly one per name in `ROLE_NAMES`. */
export const ROLES = {
  'console-admin': {
    relation: 'admin',
    objectType: 'console',
    objectId: GLOBAL_OBJECT_ID,
    lockScope: 'role',
    consoleOnly: true,
    keepsHolder: true,
  },
  // Granted at each console sign-in (R9): frequent and independent, like portal user.
  'console-staff': {
    relation: 'staff',
    objectType: 'console',
    objectId: GLOBAL_OBJECT_ID,
    lockScope: 'tuple',
    consoleOnly: true,
    keepsHolder: false,
  },
  'portal-user': {
    relation: 'user',
    objectType: 'portal',
    objectId: GLOBAL_OBJECT_ID,
    lockScope: 'tuple',
    consoleOnly: false,
    keepsHolder: false,
  },
  // A member may leave (R32), so self-revoke isn't refused; the last-admin rule (R21) is counted per workspace (KTD4).
  'workspace-admin': workspaceRole('admin', false),
  'workspace-editor': workspaceRole('editor', false),
  'workspace-viewer': workspaceRole('viewer', false),
} as const satisfies Record<RoleName, RoleDefinition>;

/** The 503 message when OpenFGA cannot answer a role check or change. */
export const AUTHZ_UNAVAILABLE_MESSAGE = 'Authorization is temporarily unavailable';

/** The derived relation guards check (KTD4), so a later suspension changes the model, not the code. */
export const ACCESS_RELATION = 'can_access';

/** The role's object id: its fixed `sdg`, or the workspace id the caller supplied. Throws when they don't fit. */
export function objectIdOf<R extends RoleName>(role: R, ...[objectId]: ObjectIdArgs<R>): string {
  const fixed: string | null = ROLES[role].objectId;
  if (fixed !== null && (objectId === undefined || objectId === fixed)) return fixed;
  if (fixed === null && objectId) return objectId;
  throw new Error(`Role ${role} ${fixed === null ? 'needs an object id' : `is on ${fixed} only`}`);
}

/** `console:sdg`, `workspace:<workspaceId>` */
export function objectOf<R extends RoleName>(role: R, ...objectId: ObjectIdArgs<R>): string {
  return `${ROLES[role].objectType}:${objectIdOf(role, ...objectId)}`;
}

/** OpenFGA's user for a principal: `user:<principalId>` (KTD4). */
export function userOf(principalId: string): string {
  return `user:${principalId}`;
}

/** The principal id in `user:<principalId>`, or null for anything else. */
export function principalIdOf(user: string): string | null {
  return user.startsWith('user:') ? user.slice('user:'.length) : null;
}

/** The tuple a grant writes and a revoke deletes. */
export function roleTuple<R extends RoleName>(role: R, principalId: string, ...objectId: ObjectIdArgs<R>): TupleKey {
  return { user: userOf(principalId), relation: ROLES[role].relation, object: objectOf(role, ...objectId) };
}

/** The tuple a guard checks: `can_access` on the role's object. */
export function accessTuple<R extends RoleName>(role: R, principalId: string, ...objectId: ObjectIdArgs<R>): TupleKey {
  return { user: userOf(principalId), relation: ACCESS_RELATION, object: objectOf(role, ...objectId) };
}

/** Every holder of the role, as a read filter. */
export function holdersFilter<R extends RoleName>(role: R, ...objectId: ObjectIdArgs<R>): TupleFilter {
  return { object: objectOf(role, ...objectId), relation: ROLES[role].relation };
}

/** The person's tuple for the role, if held, as a read filter. */
export function holderFilter<R extends RoleName>(
  role: R,
  principalId: string,
  ...objectId: ObjectIdArgs<R>
): TupleFilter {
  return { ...holdersFilter(role, ...objectId), user: userOf(principalId) };
}

/** The role a history row's relation and object name, or null when SDG has no such role. */
export function roleNamed(relation: string, objectType: string, objectId: string): RoleName | null {
  return (
    ROLE_NAMES.find((name) => {
      const role: RoleDefinition = ROLES[name];
      return role.relation === relation && role.objectType === objectType && (role.objectId ?? objectId) === objectId;
    }) ?? null
  );
}
