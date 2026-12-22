import type { TupleFilter, TupleKey } from './openfga.client.js';

/** What one role is in OpenFGA, and how the role-assignment protocol treats it (KTD4, KTD8, KTD11). */
export interface RoleDefinition {
  /** The role relation grants write (`admin` on `console:sdg`). */
  relation: string;
  objectType: string;
  objectId: string;
  /**
   * The advisory-lock scope (KTD8): `role` serializes every change to the role on its object (needed to count its
   * holders), `tuple` only changes to one person's tuple.
   */
  lockScope: 'role' | 'tuple';
  /** Only principals who have signed in to the console may be granted it (R7). */
  consoleOnly: boolean;
  /** The role always keeps a holder: revoking the last one, or your own, is refused (R8, KTD11). */
  keepsHolder: boolean;
}

/** The roles of this release: console admin and portal user. */
export const ROLE_NAMES = ['console-admin', 'portal-user'] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

/** Each role's definition: exactly one per name in `ROLE_NAMES`. */
export const ROLES = {
  'console-admin': {
    relation: 'admin',
    objectType: 'console',
    objectId: 'sdg',
    lockScope: 'role',
    consoleOnly: true,
    keepsHolder: true,
  },
  'portal-user': {
    relation: 'user',
    objectType: 'portal',
    objectId: 'sdg',
    lockScope: 'tuple',
    consoleOnly: false,
    keepsHolder: false,
  },
} as const satisfies Record<RoleName, RoleDefinition>;

/** The 503 message when OpenFGA cannot answer a role check or change. */
export const AUTHZ_UNAVAILABLE_MESSAGE = 'Authorization is temporarily unavailable';

/** The derived relation guards check (KTD4), so a later suspension changes the model, not the code. */
export const ACCESS_RELATION = 'can_access';

/** `console:sdg` */
export function objectOf(role: RoleName): string {
  const { objectType, objectId } = ROLES[role];
  return `${objectType}:${objectId}`;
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
export function roleTuple(role: RoleName, principalId: string): TupleKey {
  return { user: userOf(principalId), relation: ROLES[role].relation, object: objectOf(role) };
}

/** The tuple a guard checks: `can_access` on the role's object. */
export function accessTuple(role: RoleName, principalId: string): TupleKey {
  return { user: userOf(principalId), relation: ACCESS_RELATION, object: objectOf(role) };
}

/** Every holder of the role, as a read filter. */
export function holdersFilter(role: RoleName): TupleFilter {
  return { object: objectOf(role), relation: ROLES[role].relation };
}

/** The person's tuple for the role, if held, as a read filter. */
export function holderFilter(role: RoleName, principalId: string): TupleFilter {
  return { ...holdersFilter(role), user: userOf(principalId) };
}

/** The role a history row's relation and object name, or null when this release has no such role. */
export function roleNamed(relation: string, objectType: string, objectId: string): RoleName | null {
  return (
    ROLE_NAMES.find((name) => {
      const role = ROLES[name];
      return role.relation === relation && role.objectType === objectType && role.objectId === objectId;
    }) ?? null
  );
}
