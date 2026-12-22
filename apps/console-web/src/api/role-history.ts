import { apiRequest } from './http';
import { expectShape, isCount, isCursorPage, isNullableString, isObject, isString, oneOf, queryString } from './shapes';

export const ROLE_NAMES = ['console-admin', 'portal-user'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const ACTOR_KINDS = ['principal', 'system', 'bootstrap'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/**
 * One grant or revoke (R13, R17). `status` is `unconfirmed` while core-api doesn't yet know whether OpenFGA applied it
 * (KTD7). The actor is an admin, the system (sign-in) or the bootstrap script with the operator's IDIR username.
 */
export interface RoleEvent {
  readonly id: number;
  readonly role: RoleName | null;
  readonly relation: string;
  readonly object: string;
  readonly action: 'grant' | 'revoke';
  readonly status: 'applied' | 'unconfirmed';
  readonly subject: { readonly principalId: string; readonly name: string | null };
  readonly actor: { readonly kind: ActorKind; readonly principalId: string | null; readonly name: string | null };
  readonly reason: string | null;
  readonly createdAt: string;
}

/** A cursor page of the role history, newest first: `older` and `newer` are the next pages' cursors, or null. */
export interface RoleHistoryPage {
  readonly items: readonly RoleEvent[];
  readonly older: number | null;
  readonly newer: number | null;
}

/** At most one of `before` and `after`, each an event id; `principalId` keeps one person's events. */
export interface RoleHistoryQuery {
  readonly limit: number;
  readonly before?: string;
  readonly after?: string;
  readonly principalId?: string;
}

export const ROLE_HISTORY_PATH = '/api/v1/console/role-history';

const isSubject = (value: unknown) =>
  isObject(value) && isString(value['principalId']) && isNullableString(value['name']);

const isActor = (value: unknown) =>
  isObject(value) &&
  oneOf(ACTOR_KINDS, value['kind']) &&
  isNullableString(value['principalId']) &&
  isNullableString(value['name']);

export function isRoleEvent(value: unknown): value is RoleEvent {
  return (
    isObject(value) &&
    isCount(value['id']) &&
    (value['role'] === null || oneOf(ROLE_NAMES, value['role'])) &&
    oneOf(['grant', 'revoke'], value['action']) &&
    oneOf(['applied', 'unconfirmed'], value['status']) &&
    isSubject(value['subject']) &&
    isActor(value['actor']) &&
    isNullableString(value['reason']) &&
    isString(value['createdAt'])
  );
}

const isRoleHistoryPage = (value: unknown): value is RoleHistoryPage => isCursorPage(value, isRoleEvent);

/** A page of every grant and revoke, or one person's, newest first (R17, R18). */
export async function listRoleHistory({
  limit,
  before,
  after,
  principalId,
}: RoleHistoryQuery): Promise<RoleHistoryPage> {
  const search = queryString({ principalId, limit, before, after });
  return expectShape(await apiRequest(`${ROLE_HISTORY_PATH}?${search}`), isRoleHistoryPage);
}
