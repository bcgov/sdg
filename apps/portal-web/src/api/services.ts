import serviceRecords from './services.json' with { type: 'json' };

export interface PublishedServiceLinks {
  /** The service's information page; the card title links here. */
  readonly homepage: string;
  /** Where to start an application; when present, the card shows an Apply button. */
  readonly apply?: string;
}

export interface PublishedService {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly links: PublishedServiceLinks;
}

export const HOME_FEATURED_SERVICES_COUNT = 6;
export const SERVICES_PAGE_SIZE = 10;

/** Canonical list of published B.C. online services, sorted A–Z by name and shared by Home and Services pages. */
export const SERVICES: readonly PublishedService[] = serviceRecords.toSorted((a, b) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
);

/** Returns the trimmed URL when it parses as an `https:` URL with a non-empty hostname, otherwise `undefined`. */
export function trimHttpsUrl(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname !== '' ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

/** True when trimming the value and parsing it as a URL yields `https:` and a non-empty hostname. */
export function isHttpsUrl(value: string | undefined): boolean {
  return trimHttpsUrl(value) !== undefined;
}

/** Case-insensitive substring filter over service name and description. */
export function filterServices(
  services: readonly PublishedService[],
  query: string | undefined,
): readonly PublishedService[] {
  const normalized = query?.trim().toLowerCase() ?? '';
  if (normalized === '') return services;
  return services.filter(
    (service) =>
      service.name.toLowerCase().includes(normalized) || service.description.toLowerCase().includes(normalized),
  );
}

export interface PaginatedServices {
  readonly items: readonly PublishedService[];
  readonly total: number;
  readonly page: number;
  readonly pageCount: number;
  readonly start: number;
  readonly end: number;
}

/** Slices a list of services into a 1-based page, clamping out-of-range page numbers to valid bounds. */
export function paginateServices(
  services: readonly PublishedService[],
  requestedPage: number,
  pageSize: number = SERVICES_PAGE_SIZE,
): PaginatedServices {
  const total = services.length;
  if (total === 0) {
    return { items: [], total: 0, page: 1, pageCount: 0, start: 0, end: 0 };
  }
  const pageCount = Math.ceil(total / pageSize);
  const page = Math.min(Math.max(1, Math.trunc(requestedPage)), pageCount);
  const offset = (page - 1) * pageSize;
  const items = services.slice(offset, offset + pageSize);
  return {
    items,
    total,
    page,
    pageCount,
    start: offset + 1,
    end: offset + items.length,
  };
}
