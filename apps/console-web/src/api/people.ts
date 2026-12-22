import { apiRequest } from './http';
import { expectShape, isNullableString, isNumberedPage, isObject, isString, queryString } from './shapes';

/**
 * The roles a person holds now (core-api's role names, `role-history.ts`'s `ROLE_NAMES`; one added later reads as its
 * raw name), or `unavailable` when OpenFGA couldn't answer (KTD13).
 */
export type PersonRoles =
  | { readonly status: 'ok'; readonly held: readonly string[] }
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
  return value['status'] === 'ok' && Array.isArray(held) && held.every(isString);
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

/** Which people the Users page lists: those who signed in to the console, or to the portal. */
export const PERSON_LIST_KINDS = ['console', 'portal'] as const;
export type PersonListKind = (typeof PERSON_LIST_KINDS)[number];

/** A listed person: their latest sign-in through the listed app; in the console list, whether they hold admin. */
export interface PersonListItem {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly lastSignInAt: string;
  readonly consoleAdmin?: boolean;
}

export interface PersonListPage {
  readonly items: readonly PersonListItem[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** The people list's kind, search (name or email), sort (`name`, `email` or `lastSignIn`) and page. */
export interface PersonListQuery {
  readonly kind: PersonListKind;
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

const isPersonListItem = (value: unknown): value is PersonListItem =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  isString(value['lastSignInAt']) &&
  (value['consoleAdmin'] === undefined || typeof value['consoleAdmin'] === 'boolean');

const isPersonListPage = (value: unknown): value is PersonListPage => isNumberedPage(value, isPersonListItem);

/** One page of the people who signed in to the console or the portal (the Users page). */
export async function listPeople({ kind, limit, offset, q, sort, order }: PersonListQuery): Promise<PersonListPage> {
  const search = queryString({ kind, limit, offset, q, sort, order });
  return expectShape(await apiRequest(`${PEOPLE_PATH}?${search}`), isPersonListPage);
}
