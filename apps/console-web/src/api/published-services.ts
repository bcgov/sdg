import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { isLocalizedText, type LocalizedText } from './localized';
import { expectShape, isNumberedPage, isObject, isString, queryString } from './shapes';

export const PUBLISHED_SERVICES_PATH = '/api/v1/shared/services';
/** Few enough to read through; a longer answer asks for a narrower search. */
const RESULTS = 20;

/** A service residents can read, whichever workspace runs it. */
export interface PublishedService {
  readonly id: string;
  readonly name: LocalizedText;
}

export interface PublishedServices {
  readonly items: readonly PublishedService[];
  readonly total: number;
}

const isPublishedService = (value: unknown) =>
  isObject(value) && isString(value['id']) && isLocalizedText(value['name']);

const isPublishedServices = (value: unknown): value is PublishedServices => isNumberedPage(value, isPublishedService);

export const publishedServicesQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['shared', 'services', q],
    queryFn: async () =>
      expectShape(
        await apiRequest(`${PUBLISHED_SERVICES_PATH}?${queryString({ limit: RESULTS, offset: 0, q })}`),
        isPublishedServices,
      ),
  });
