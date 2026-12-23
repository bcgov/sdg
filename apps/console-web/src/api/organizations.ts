import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { type Coded, isCoded, isLocalizedText, isNullableLocalizedText, type LocalizedText } from './localized';
import { expectShape, isNullableString, isNumberedPage, isObject, isString, queryString } from './shapes';

export const ORGANIZATIONS_PATH = '/api/v1/console/organizations';
/** The most a numbered list answers at once. */
const MAX_PAGE = 100;

export interface ContactPoint {
  readonly telephone: string | null;
  readonly email: string | null;
  readonly contactPage: string | null;
}

/** A public organization that services name, in CPOV's PublicOrganisation terms. */
export interface Organization {
  readonly id: string;
  readonly prefLabel: LocalizedText;
  readonly altLabel: readonly LocalizedText[];
  readonly classification: Coded | null;
  /** The region it serves. */
  readonly spatial: Coded;
  readonly subOrganizationOf: { readonly id: string; readonly prefLabel: LocalizedText } | null;
  readonly description: LocalizedText | null;
  readonly homepage: string | null;
  readonly contactPoint: ContactPoint;
  readonly sdg: {
    readonly registryId: string | null;
    readonly retiredAt: string | null;
    readonly createdAt: string;
    readonly updatedAt: string;
  };
}

export interface NewOrganization {
  readonly prefLabel: LocalizedText;
  readonly altLabel: readonly LocalizedText[];
  readonly classification: string | null;
  readonly spatial: string;
  readonly subOrganizationOf: string | null;
  readonly description: LocalizedText | null;
  readonly homepage: string | null;
  readonly contactPoint: ContactPoint;
}

export interface OrganizationPage {
  readonly items: readonly Organization[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** The list's search (name and other names), retired and type filters, sort (`name` or `classification`) and page. */
export interface OrganizationListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly retired: 'false' | 'true' | 'all';
  readonly classification?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

const isContactPoint = (value: unknown): value is ContactPoint =>
  isObject(value) &&
  isNullableString(value['telephone']) &&
  isNullableString(value['email']) &&
  isNullableString(value['contactPage']);

const isOrganization = (value: unknown): value is Organization =>
  isObject(value) &&
  isString(value['id']) &&
  isLocalizedText(value['prefLabel']) &&
  Array.isArray(value['altLabel']) &&
  value['altLabel'].every(isLocalizedText) &&
  (value['classification'] === null || isCoded(value['classification'])) &&
  isCoded(value['spatial']) &&
  (value['subOrganizationOf'] === null || isCoded(value['subOrganizationOf'])) &&
  isNullableLocalizedText(value['description']) &&
  isNullableString(value['homepage']) &&
  isContactPoint(value['contactPoint']) &&
  isObject(value['sdg']) &&
  isNullableString(value['sdg']['registryId']) &&
  isNullableString(value['sdg']['retiredAt']) &&
  isString(value['sdg']['createdAt']) &&
  isString(value['sdg']['updatedAt']);

const isOrganizationPage = (value: unknown): value is OrganizationPage => isNumberedPage(value, isOrganization);

const organizationPath = (id: string) => `${ORGANIZATIONS_PATH}/${encodeURIComponent(id)}`;

export async function listOrganizations(query: OrganizationListQuery): Promise<OrganizationPage> {
  const { limit, offset, q, retired, classification, sort, order } = query;
  const search = queryString({ limit, offset, q, retired, classification, sort, order });
  return expectShape(await apiRequest(`${ORGANIZATIONS_PATH}?${search}`), isOrganizationPage);
}

/** Every organization that can be chosen (none retired), by name, over as many pages as that takes. */
export async function fetchCurrentOrganizations(): Promise<readonly Organization[]> {
  const page = (offset: number) =>
    listOrganizations({ limit: MAX_PAGE, offset, retired: 'false', sort: 'name', order: 'asc' });
  const first = await page(0);
  const more = Math.max(0, Math.ceil(first.total / MAX_PAGE) - 1);
  const rest = await Promise.all(Array.from({ length: more }, (_, index) => page((index + 1) * MAX_PAGE)));
  return [first, ...rest].flatMap(({ items }) => items);
}

export async function fetchOrganization(id: string): Promise<Organization> {
  return expectShape(await apiRequest(organizationPath(id)), isOrganization);
}

export async function createOrganization(body: NewOrganization): Promise<Organization> {
  return expectShape(await apiRequest(ORGANIZATIONS_PATH, { method: 'POST', body }), isOrganization);
}

export async function editOrganization(id: string, body: Partial<NewOrganization>): Promise<Organization> {
  return expectShape(await apiRequest(organizationPath(id), { method: 'PATCH', body }), isOrganization);
}

export async function retireOrganization(id: string): Promise<Organization> {
  return expectShape(await apiRequest(`${organizationPath(id)}/retire`, { method: 'POST' }), isOrganization);
}

export async function restoreOrganization(id: string): Promise<Organization> {
  return expectShape(await apiRequest(`${organizationPath(id)}/restore`, { method: 'POST' }), isOrganization);
}

/** One invalidation of `all` refreshes the lists, the details and the choices. */
export const organizationKeys = {
  all: ['console', 'organizations'] as const,
  list: (query: OrganizationListQuery) => ['console', 'organizations', 'list', query] as const,
  detail: (id: string) => ['console', 'organizations', 'detail', id] as const,
  current: ['console', 'organizations', 'current'] as const,
};

export const organizationQueryOptions = (id: string) =>
  queryOptions({ queryKey: organizationKeys.detail(id), queryFn: () => fetchOrganization(id) });

export const currentOrganizationsQueryOptions = queryOptions({
  queryKey: organizationKeys.current,
  queryFn: fetchCurrentOrganizations,
});
