import { FEATURE_FLAG_AUDIENCES } from '@repo/database';
import { z } from 'zod';

import { roleNameSchema } from '../authz/authz.schemas.js';
import { enteredText } from '../common/entered-text.js';
import { numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';

/** POST /internal/principals/login: the principal, and the profile the BFF keeps in its session for /api/auth/me. */
export const loginResponseSchema = z.object({
  principalId: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

/** GET /api/v1/shared/me. */
export const principalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
});
export type PrincipalResponse = z.infer<typeof principalSchema>;

/** Which app a person signs in to, from their identities' sign-in markers (KTD5). */
export const personKindSchema = z.enum(['resident', 'console-user']);
export type PersonKind = z.infer<typeof personKindSchema>;

export const PEOPLE_SEARCH_LIMIT = 20;

/** POST /api/v1/console/people/search: a partial name or email, and the flag audience to search within (KTD9). */
export const peopleSearchSchema = z.object({
  query: enteredText().trim().min(2),
  audience: z.enum(FEATURE_FLAG_AUDIENCES),
});
export type PeopleSearch = z.infer<typeof peopleSearchSchema>;

/** A person found by search: `resident` once they signed in to the portal, otherwise `console-user` (KTD5). */
export const personSchema = z.object({
  principalId: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  kind: personKindSchema,
  lastSignInAt: z.iso.datetime(),
});
export type PersonView = z.infer<typeof personSchema>;

/** At most PEOPLE_SEARCH_LIMIT people by name; `more` when others also matched. */
export const peopleSearchResultSchema = z.object({
  results: z.array(personSchema),
  more: z.boolean(),
});
export type PeopleSearchResult = z.infer<typeof peopleSearchResultSchema>;

/** The roles a person holds now, from OpenFGA, or `unavailable` when it could not answer. */
export const personRolesSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), held: z.array(roleNameSchema) }),
  z.object({ status: z.literal('unavailable') }),
]);
export type PersonRoles = z.infer<typeof personRolesSchema>;

/**
 * GET /api/v1/console/people/:principalId: details, the latest sign-in through each app (null if never), and the
 * roles held now. Their history is `GET /api/v1/console/role-history?principalId=`.
 */
export const personDetailSchema = z.object({
  principalId: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  createdAt: z.iso.datetime(),
  portalSignedInAt: z.iso.datetime().nullable(),
  consoleSignedInAt: z.iso.datetime().nullable(),
  roles: personRolesSchema,
});
export type PersonDetail = z.infer<typeof personDetailSchema>;

/** Which people the console's Users page lists: those who signed in to the console, or to the portal. */
export const PERSON_LIST_KINDS = ['console', 'portal'] as const;
export type PersonListKind = (typeof PERSON_LIST_KINDS)[number];

/**
 * GET /api/v1/console/people: `kind` (console, the default, or portal), a search on name or email, sorted by name
 * (default), email or their latest sign-in through that app, newest first. The principal id breaks ties.
 */
export const personListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', email: 'asc', lastSignIn: 'desc' },
  defaultSort: 'name',
  filters: { kind: z.enum(PERSON_LIST_KINDS).default('console') },
});
export type PersonListQuery = z.output<typeof personListQuerySchema>;
export type PersonListSortColumn = PersonListQuery['sort'];

/**
 * A person in the list: their latest sign-in through the listed app and, in the console list only, whether they hold
 * console admin now (from OpenFGA).
 */
export const personListItemSchema = z.object({
  principalId: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  lastSignInAt: z.iso.datetime(),
  consoleAdmin: z.boolean().optional(),
});
export type PersonListItem = z.infer<typeof personListItemSchema>;

export const personListPageSchema = numberedPageSchema(personListItemSchema);
export type PersonListPage = z.infer<typeof personListPageSchema>;
