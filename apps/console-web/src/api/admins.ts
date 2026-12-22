import { apiRequest } from './http';
import { isRoleEvent, type RoleEvent } from './role-history';
import { expectShape, isObject } from './shapes';

/** A grant or revoke's answer (KTD10): the history event when it changed something, else `changed: false` (R15). */
export type RoleChange = { readonly changed: true; readonly event: RoleEvent } | { readonly changed: false };

export const ADMINS_PATH = '/api/v1/console/admins';

const isRoleChange = (value: unknown): value is RoleChange =>
  isObject(value) && (value['changed'] === false || (value['changed'] === true && isRoleEvent(value['event'])));

const adminPath = (principalId: string) => `${ADMINS_PATH}/${encodeURIComponent(principalId)}`;

/** Grants console admin with a reason (R7). */
export async function grantAdmin(principalId: string, reason: string): Promise<RoleChange> {
  return expectShape(await apiRequest(adminPath(principalId), { method: 'PUT', body: { reason } }), isRoleChange);
}

/** Revokes console admin with a reason (R7, R8); the reason goes in the DELETE's body. */
export async function revokeAdmin(principalId: string, reason: string): Promise<RoleChange> {
  return expectShape(await apiRequest(adminPath(principalId), { method: 'DELETE', body: { reason } }), isRoleChange);
}
