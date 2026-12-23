import type { WorkspaceRole } from '@repo/database';

import type { TupleFilter, TupleKey } from './openfga.client.js';

/** What one role is in OpenFGA, and how the role-assignment protocol treats it. */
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
   * The advisory-lock scope: `role` serializes every change to the role on its object (needed to count its
   * holders), `tuple` only changes to one person's tuple, and `object` every change to any role on the object (one
   * lock per workspace, covering its three relations).
   */
  lockScope: 'role' | 'tuple' | 'object';
  /** Only principals who have signed in to the console may be granted it. */
  consoleOnly: boolean;
  /** The role always keeps a holder: revoking the last one, or your own, is refused. */
  keepsHolder: boolean;
}

/** The object id of every global role: `console:sdg`, `portal:sdg`. */
export const GLOBAL_OBJECT_ID = 'sdg';

/** The workspace roles: one per person per workspace, on `workspace:<workspaceId>`. */
export const WORKSPACE_ROLE_NAMES = ['workspace-admin', 'workspace-editor', 'workspace-viewer'] as const;
export type WorkspaceRoleName = (typeof WORKSPACE_ROLE_NAMES)[number];

export const ROLE_NAMES = ['console-admin', 'console-staff', 'portal-user', ...WORKSPACE_ROLE_NAMES] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

/**
 * The roles copied from OpenFGA at cutover: until their copy is recorded, OpenFGA stays their source (`rolesOf`,
 * `holders`), and `authz-reconcile` compares their tuples with the role history instead of the tables and removes no
 * drift for them. Every other role, and the workspace tuples, sync from the tables from the first run.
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
  // Granted at each console sign-in: frequent and independent, like portal user.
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
  // A member may leave, so self-revoke isn't refused; the last-admin rule is counted per workspace.
  'workspace-admin': workspaceRole('admin', false),
  'workspace-editor': workspaceRole('editor', false),
  'workspace-viewer': workspaceRole('viewer', false),
} as const satisfies Record<RoleName, RoleDefinition>;

/** The 503 message when OpenFGA cannot answer a role check or change. */
export const AUTHZ_UNAVAILABLE_MESSAGE = 'Authorization is temporarily unavailable';

/** The derived relation guards check, so a later suspension changes the model, not the code. */
export const ACCESS_RELATION = 'can_access';

function resolveObjectId(role: RoleName, objectId: string | undefined): string {
  const fixed: string | null = ROLES[role].objectId;
  if (fixed !== null && (objectId === undefined || objectId === fixed)) return fixed;
  if (fixed === null && objectId) return objectId;
  const problem = fixed === null ? 'needs an object id' : `is on ${fixed} only`;
  throw new Error(`Role ${role} ${problem}`);
}

/** OpenFGA's object: `console:sdg`, `workspace:<workspaceId>`. */
export const objectString = (objectType: string, objectId: string): string => `${objectType}:${objectId}`;

const resolveObject = (role: RoleName, objectId: string | undefined): string =>
  objectString(ROLES[role].objectType, resolveObjectId(role, objectId));

const resolveTuple = (role: RoleName, principalId: string, objectId: string | undefined): TupleKey => ({
  user: userOf(principalId),
  relation: ROLES[role].relation,
  object: resolveObject(role, objectId),
});

/** The role's object id: its fixed `sdg`, or the workspace id the caller supplied. Throws when they don't fit. */
export function objectIdOf<R extends RoleName>(role: R, ...[objectId]: ObjectIdArgs<R>): string {
  return resolveObjectId(role, objectId);
}

/** `console:sdg`, `workspace:<workspaceId>` */
export function objectOf<R extends RoleName>(role: R, ...[objectId]: ObjectIdArgs<R>): string {
  return resolveObject(role, objectId);
}

/** OpenFGA's user for a principal: `user:<principalId>`. */
export function userOf(principalId: string): string {
  return `user:${principalId}`;
}

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/**
 * The principal id in `user:<principalId>`, or null for anything else: another type, or a `user:` id that isn't a
 * UUID, which core-api never writes and Postgres can't compare with a principal id.
 */
export function principalIdOf(user: string): string | null {
  const id = user.startsWith('user:') ? user.slice('user:'.length) : null;
  return id !== null && UUID.test(id) ? id : null;
}

/** The tuple a grant writes and a revoke deletes. */
export function roleTuple<R extends RoleName>(role: R, principalId: string, ...[objectId]: ObjectIdArgs<R>): TupleKey {
  return resolveTuple(role, principalId, objectId);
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

/** The roles held outside any workspace: one `principal_roles` row per principal and role. */
export type GlobalRoleName = Exclude<RoleName, WorkspaceRoleName>;

export function isWorkspaceRole(role: RoleName): role is WorkspaceRoleName {
  return ROLES[role].objectType === 'workspace';
}

/** One person's role on one object: the workspace id is required for a workspace role, absent for a global one. */
export interface RoleTarget {
  role: RoleName;
  principalId: string;
  /** The workspace id, for a workspace role. */
  objectId?: string;
}

/** `objectIdOf` for a target. */
export const targetObjectId = ({ role, objectId }: Pick<RoleTarget, 'role' | 'objectId'>): string =>
  resolveObjectId(role, objectId);

/** `objectOf` for a target. */
export const targetObject = ({ role, objectId }: Pick<RoleTarget, 'role' | 'objectId'>): string =>
  resolveObject(role, objectId);

/** `roleTuple` for a target. */
export const targetTuple = ({ role, principalId, objectId }: RoleTarget): TupleKey =>
  resolveTuple(role, principalId, objectId);

const MEMBER_ROLES = {
  'workspace-admin': 'admin',
  'workspace-editor': 'editor',
  'workspace-viewer': 'viewer',
} as const satisfies Record<WorkspaceRoleName, WorkspaceRole>;

/** `workspace-editor` for a `workspace_members` row's `editor`, and back. */
export const workspaceRoleOf = (memberRole: WorkspaceRole): WorkspaceRoleName => `workspace-${memberRole}`;
export const memberRoleOf = (role: WorkspaceRoleName): WorkspaceRole => MEMBER_ROLES[role];
