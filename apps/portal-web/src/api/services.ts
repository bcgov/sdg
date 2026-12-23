import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';

export const SERVICES_PATH = '/api/v1/shared/services';
export const HOME_FEATURED_SERVICES_COUNT = 6;
export const SERVICES_PAGE_SIZE = 12;

/** Text by language. English is always there, and the only language shown in this release (R12). */
export interface LocalizedText {
  readonly en: string;
}

/** A published service as lists show it. */
export interface ServiceSummary {
  readonly id: string;
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
  /** Where the service itself is, outside the portal. */
  readonly sdg: { readonly accessURL: string | null };
}

/** One page of the published services, by name. `offset` is the page answered: the last one when asked past the end. */
export interface ServiceList {
  readonly items: readonly ServiceSummary[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export interface ServiceListQuery {
  /** 1-based. */
  readonly page: number;
  readonly pageSize: number;
  readonly q?: string;
}

export const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

export const isLocalizedText = (value: unknown): value is LocalizedText =>
  isObject(value) && typeof value['en'] === 'string';

const isServiceSummary = (value: unknown): value is ServiceSummary =>
  isObject(value) &&
  typeof value['id'] === 'string' &&
  isLocalizedText(value['name']) &&
  (value['description'] === null || isLocalizedText(value['description'])) &&
  isObject(value['sdg']) &&
  (value['sdg']['accessURL'] === null || typeof value['sdg']['accessURL'] === 'string');

const isServiceList = (value: unknown): value is ServiceList =>
  isObject(value) &&
  Array.isArray(value['items']) &&
  value['items'].every(isServiceSummary) &&
  [value['total'], value['limit'], value['offset']].every(Number.isInteger);

export async function fetchServices({ page, pageSize, q }: ServiceListQuery): Promise<ServiceList> {
  const search = new URLSearchParams({ limit: String(pageSize), offset: String((page - 1) * pageSize) });
  if (q) search.set('q', q);
  const body = await apiRequest(`${SERVICES_PATH}?${search}`, { needsSession: false });
  if (!isServiceList(body)) throw new Error(`GET ${SERVICES_PATH} returned an unexpected body`);
  return body;
}

export const servicesQueryOptions = (query: ServiceListQuery) =>
  queryOptions({
    queryKey: ['shared', 'services', 'list', query] as const,
    queryFn: () => fetchServices(query),
    // A failed load shows its error, which offers Retry, at once.
    retry: false,
    // The last results stay up while another page or search loads.
    placeholderData: keepPreviousData,
  });

/** The trimmed URL when it is an absolute `https:` one, otherwise `undefined`: the only addresses shown as links. */
export function trimHttpsUrl(value: string | null): string | undefined {
  const trimmed = value?.trim() ?? '';
  try {
    return new URL(trimmed).protocol === 'https:' ? trimmed : undefined;
  } catch {
    return undefined;
  }
}
