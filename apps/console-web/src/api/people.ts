import { apiRequest } from './http';
import { ROLE_NAMES, type RoleName } from './role-history';
import { expectShape, isNullableString, isObject, isString, oneOf } from './shapes';

/** The roles a person holds now, or `unavailable` when OpenFGA couldn't answer (KTD13). */
export type PersonRoles =
  | { readonly status: 'ok'; readonly held: readonly RoleName[] }
  | { readonly status: 'unavailable' };

/** A person's details, their latest sign-in through each app (null if never) and their roles now (R18). */
export interface PersonDetail {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly createdAt: string;
  readonly portalSignedInAt: string | null;
  readonly consoleSignedInAt: string | null;
  readonly roles: PersonRoles;
}

export const PEOPLE_PATH = '/api/v1/console/people';

function isRoles(value: unknown): value is PersonRoles {
  if (!isObject(value)) return false;
  if (value['status'] === 'unavailable') return true;
  const { held } = value;
  return value['status'] === 'ok' && Array.isArray(held) && held.every((role) => oneOf(ROLE_NAMES, role));
}

const isPersonDetail = (value: unknown): value is PersonDetail =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  isString(value['createdAt']) &&
  isNullableString(value['portalSignedInAt']) &&
  isNullableString(value['consoleSignedInAt']) &&
  isRoles(value['roles']);

export async function fetchPerson(principalId: string): Promise<PersonDetail> {
  return expectShape(await apiRequest(`${PEOPLE_PATH}/${encodeURIComponent(principalId)}`), isPersonDetail);
}
