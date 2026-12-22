import { apiRequest } from './http';
import { expectShape, isCount, isCursorPage, isNullableString, isObject, isString, oneOf, queryString } from './shapes';

/** Every role core-api names today (R1, R11, R17); a role added later still reads, as its raw name. */
export const ROLE_NAMES = [
  'console-admin',
  'console-staff',
  'portal-user',
  'workspace-admin',
  'workspace-editor',
  'workspace-viewer',
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const ACTOR_KINDS = ['principal', 'system', 'bootstrap'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/**
 * One grant or revoke (R13, R17, R22). `status` is `unconfirmed` until OpenFGA has the change (KTD2, KTD7). `role` is
 * any role core-api names, null for a relation it has no role for; `workspace` is a workspace role's workspace, with
 * its current name, and null for a global role. The actor is a person, the system (sign-in or the sync job, told
 * apart by `reason`) or the bootstrap script with the operator's IDIR username.
 */
export interface RoleEvent {
  readonly id: number;
  readonly role: string | null;
  readonly relation: string;
  readonly object: string;
  readonly action: 'grant' | 'revoke';
  readonly status: 'applied' | 'unconfirmed';
  readonly subject: { readonly principalId: string; readonly name: string | null };
  readonly workspace: { readonly id: string; readonly name: string | null } | null;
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

const isWorkspace = (value: unknown) =>
  value === null || (isObject(value) && isString(value['id']) && isNullableString(value['name']));

const isActor = (value: unknown) =>
  isObject(value) &&
  oneOf(ACTOR_KINDS, value['kind']) &&
  isNullableString(value['principalId']) &&
  isNullableString(value['name']);

/** A role-history row as core-api sends it; lenient on `role` only, so a role added later doesn't break the page. */
export function isRoleEvent(value: unknown): value is RoleEvent {
  return (
    isObject(value) &&
    isCount(value['id']) &&
    isNullableString(value['role']) &&
    isString(value['relation']) &&
    isString(value['object']) &&
    oneOf(['grant', 'revoke'], value['action']) &&
    oneOf(['applied', 'unconfirmed'], value['status']) &&
    isSubject(value['subject']) &&
    isWorkspace(value['workspace']) &&
    isActor(value['actor']) &&
    isNullableString(value['reason']) &&
    isString(value['createdAt'])
  );
}

const isRoleHistoryPage = (value: unknown): value is RoleHistoryPage => isCursorPage(value, isRoleEvent);

/** A page of every grant and revoke, or one person's, newest first, workspace roles included (R17, R18, R22). */
export async function listRoleHistory({
  limit,
  before,
  after,
  principalId,
}: RoleHistoryQuery): Promise<RoleHistoryPage> {
  const search = queryString({ principalId, limit, before, after });
  return expectShape(await apiRequest(`${ROLE_HISTORY_PATH}?${search}`), isRoleHistoryPage);
}
