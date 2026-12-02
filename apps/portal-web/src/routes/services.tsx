import { createFileRoute } from '@tanstack/react-router';

import { ServicesPage } from '../components/services-page';

interface ServicesSearch {
  q?: string;
  page?: number;
}

const POSITIVE_INT = /^[1-9]\d*$/;

/** The router keeps search values as strings; a blank query means none. */
function parseQuery(value: unknown): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed === '' ? undefined : trimmed;
}

/** Strict positive-integer page parser; omits page 1 and invalid values to keep `/services` canonical. */
function parsePage(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 1 ? value : undefined;
  }
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!POSITIVE_INT.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 1 ? parsed : undefined;
}

export const Route = createFileRoute('/services')({
  // `q` and `page` are always returned, even as undefined, so blank/invalid raw params can't leak through merged search.
  validateSearch: (search): ServicesSearch => ({
    q: parseQuery(search['q']),
    page: parsePage(search['page']),
  }),
  component: ServicesRoute,
});

function ServicesRoute() {
  const { q, page } = Route.useSearch();
  return <ServicesPage query={q} page={page ?? 1} tab="all" />;
}
