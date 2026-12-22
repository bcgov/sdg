import { apiRequest } from './http';
import { isRoleEvent, type RoleEvent } from './role-history';
import { expectShape, isNullableString, isNumberedPage, isObject, isString, queryString } from './shapes';

/** A current console admin; `grantedAt` is their latest applied grant, null when the history holds none. */
export interface Admin {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly grantedAt: string | null;
}

export interface AdminListPage {
  readonly items: readonly Admin[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** The admin list's search (name or email), sort (`name`, `email` or `grantedAt`) and page. */
export interface AdminListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

/** A grant or revoke's answer (KTD10): the history event when it changed something, else `changed: false` (R15). */
export type RoleChange = { readonly changed: true; readonly event: RoleEvent } | { readonly changed: false };

export const ADMINS_PATH = '/api/v1/console/admins';

const isAdmin = (value: unknown): value is Admin =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  isNullableString(value['grantedAt']);

const isAdminPage = (value: unknown): value is AdminListPage => isNumberedPage(value, isAdmin);

const isRoleChange = (value: unknown): value is RoleChange =>
  isObject(value) && (value['changed'] === false || (value['changed'] === true && isRoleEvent(value['event'])));

const adminPath = (principalId: string) => `${ADMINS_PATH}/${encodeURIComponent(principalId)}`;

/** One page of the current console admins (R7). */
export async function listAdmins({ limit, offset, q, sort, order }: AdminListQuery): Promise<AdminListPage> {
  const search = queryString({ limit, offset, q, sort, order });
  return expectShape(await apiRequest(`${ADMINS_PATH}?${search}`), isAdminPage);
}

/** Grants console admin with a reason (R7). */
export async function grantAdmin(principalId: string, reason: string): Promise<RoleChange> {
  return expectShape(await apiRequest(adminPath(principalId), { method: 'PUT', body: { reason } }), isRoleChange);
}

/** Revokes console admin with a reason (R7, R8); the reason goes in the DELETE's body. */
export async function revokeAdmin(principalId: string, reason: string): Promise<RoleChange> {
  return expectShape(await apiRequest(adminPath(principalId), { method: 'DELETE', body: { reason } }), isRoleChange);
}
