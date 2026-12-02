import { describe, expect, it } from 'vitest';

import {
  filterServices,
  HOME_FEATURED_SERVICES_COUNT,
  isHttpsUrl,
  paginateServices,
  SERVICES,
  SERVICES_PAGE_SIZE,
  trimHttpsUrl,
} from './services';

describe('SERVICES catalogue', () => {
  it('contains all 29 published services sorted A-Z with unique IDs and valid HTTPS URLs', () => {
    expect(SERVICES).toHaveLength(29);
    expect(HOME_FEATURED_SERVICES_COUNT).toBe(6);
    expect(SERVICES_PAGE_SIZE).toBe(12);

    const ids = new Set(SERVICES.map((service) => service.id));
    expect(ids.size).toBe(29);

    const names = SERVICES.map((service) => service.name);
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));

    for (const service of SERVICES) {
      expect(service.name.trim().length).toBeGreaterThan(0);
      expect(service.description.trim().length).toBeGreaterThan(0);
      expect(isHttpsUrl(service.links.homepage)).toBe(true);
    }
    const applyLinks = SERVICES.flatMap((service) => (service.links.apply === undefined ? [] : [service.links.apply]));
    expect(applyLinks.filter((link) => !isHttpsUrl(link))).toEqual([]);
  });

  it('gives Change your address its information page and an apply link', () => {
    expect(SERVICES.find((service) => service.name === 'Change your address')?.links).toEqual({
      homepage:
        'https://www2.gov.bc.ca/gov/content/governments/government-id/bc-services-card/your-card/change-personal-information#address',
      apply: 'https://addresschange.gov.bc.ca/',
    });
    expect(SERVICES.filter((service) => service.links.apply !== undefined).map((service) => service.name)).toEqual([
      'Change your address',
    ]);
  });

  it('keeps the first six A-Z services for the home page, including Change your address', () => {
    expect(SERVICES.slice(0, HOME_FEATURED_SERVICES_COUNT).map((service) => service.name)).toEqual([
      'AccessMyHealth',
      'BC Parks Day-Use Pass',
      'BC Registries',
      'Billing & Payment Services',
      'Canada Revenue Agency - CRA Account',
      'Change your address',
    ]);
  });
});

describe('isHttpsUrl / trimHttpsUrl', () => {
  it('accepts valid https URLs and trims surrounding whitespace', () => {
    expect(isHttpsUrl('https://ess.gov.bc.ca')).toBe(true);
    expect(isHttpsUrl('  https://www.healthgateway.gov.bc.ca/path?x=1  ')).toBe(true);
    expect(trimHttpsUrl('  https://ess.gov.bc.ca  ')).toBe('https://ess.gov.bc.ca');
  });

  it('rejects non-https, empty, relative, or malformed URLs', () => {
    for (const invalid of [
      undefined,
      '',
      '   ',
      'http://example.com',
      'javascript:alert(1)',
      '/services',
      'https://',
      'not a url',
    ]) {
      expect(isHttpsUrl(invalid)).toBe(false);
      expect(trimHttpsUrl(invalid)).toBeUndefined();
    }
  });
});

describe('filterServices', () => {
  it('returns the full list when the query is undefined or blank', () => {
    expect(filterServices(SERVICES, undefined)).toHaveLength(29);
    expect(filterServices(SERVICES, '')).toHaveLength(29);
    expect(filterServices(SERVICES, '   ')).toHaveLength(29);
  });

  it('matches case-insensitively on service name and description', () => {
    const byName = filterServices(SERVICES, 'health gateway');
    expect(byName.map((service) => service.name)).toEqual(['Health Gateway']);

    const byDescription = filterServices(SERVICES, 'immunizations');
    expect(byDescription.map((service) => service.name)).toEqual(['Health Gateway']);

    const multiple = filterServices(SERVICES, 'Public Guardian and Trustee');
    expect(multiple).toHaveLength(2);
  });

  it('returns an empty list when nothing matches', () => {
    expect(filterServices(SERVICES, 'zzznomatch')).toEqual([]);
  });
});

describe('paginateServices', () => {
  it('splits 29 services into pages of 12 with accurate ranges', () => {
    const page1 = paginateServices(SERVICES, 1);
    expect(page1).toMatchObject({ total: 29, page: 1, pageCount: 3, start: 1, end: 12 });
    expect(page1.items).toHaveLength(12);
    expect(page1.items[0]?.id).toBe(SERVICES[0]?.id);

    const page2 = paginateServices(SERVICES, 2);
    expect(page2).toMatchObject({ total: 29, page: 2, pageCount: 3, start: 13, end: 24 });
    expect(page2.items).toHaveLength(12);
    expect(page2.items[0]?.id).toBe(SERVICES[12]?.id);

    const page3 = paginateServices(SERVICES, 3);
    expect(page3).toMatchObject({ total: 29, page: 3, pageCount: 3, start: 25, end: 29 });
    expect(page3.items).toHaveLength(5);
    expect(page3.items[0]?.id).toBe(SERVICES[24]?.id);
  });

  it('clamps low and past-the-end page numbers to valid bounds', () => {
    expect(paginateServices(SERVICES, 0)).toMatchObject({ page: 1, start: 1, end: 12 });
    expect(paginateServices(SERVICES, -5)).toMatchObject({ page: 1, start: 1, end: 12 });
    expect(paginateServices(SERVICES, 99)).toMatchObject({ page: 3, start: 25, end: 29 });
  });

  it('handles an empty list cleanly', () => {
    const empty = paginateServices([], 1);
    expect(empty).toEqual({ items: [], total: 0, page: 1, pageCount: 0, start: 0, end: 0 });
  });
});
