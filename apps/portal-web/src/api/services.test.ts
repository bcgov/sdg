import { describe, expect, it } from 'vitest';

import { FULL_GUIDE } from '../test-support/published-services';
import { stubServices } from '../test-support/stub-services';
import { ApiError } from './http';
import { fetchServiceGuide } from './service-guide';
import { fetchServices, trimHttpsUrl } from './services';

describe('fetchServices', () => {
  it('Should ask for a page by limit and offset, with the search only when there is one (R29)', async () => {
    const asked = stubServices();
    const first = await fetchServices({ page: 1, pageSize: 6 });
    expect(first).toMatchObject({ total: 29, limit: 6, offset: 0 });
    await fetchServices({ page: 3, pageSize: 12, q: 'dog & cat' });
    expect(asked).toEqual([
      '/api/v1/shared/services?limit=6&offset=0',
      '/api/v1/shared/services?limit=12&offset=24&q=dog+%26+cat',
    ]);
  });

  it('Should never read a 401 as an ended session, since the services are public (R29)', async () => {
    stubServices(() => ({ status: 401, json: { statusCode: 401 } }));
    const refusal = { name: 'ApiError', kind: 'unexpected', status: 401 };
    await expect(fetchServices({ page: 1, pageSize: 6 })).rejects.toMatchObject(refusal);
    await expect(fetchServiceGuide('one')).rejects.toMatchObject(refusal);
  });

  it.each([{ items: [{ id: 's-1' }], total: 1, limit: 6, offset: 0 }, [], '<html>gateway</html>'])(
    'Should reject the body %j, which is not a list of services',
    async (json) => {
      stubServices(() => ({ status: 200, json }));
      await expect(fetchServices({ page: 1, pageSize: 6 })).rejects.toThrow('unexpected body');
    },
  );
});

describe('fetchServiceGuide', () => {
  it('Should read a guide by id, keeping an odd id inside its path segment (R27)', async () => {
    const asked = stubServices();
    await expect(fetchServiceGuide(FULL_GUIDE.id)).resolves.toEqual(FULL_GUIDE);
    await expect(fetchServiceGuide('a/b?c')).rejects.toBeInstanceOf(ApiError);
    expect(asked).toEqual([`/api/v1/shared/services/${FULL_GUIDE.id}`, '/api/v1/shared/services/a%2Fb%3Fc']);
  });

  it('Should reject a guide that is missing one of its lists', async () => {
    stubServices(() => ({ status: 200, json: { ...FULL_GUIDE, hasChannel: undefined } }));
    await expect(fetchServiceGuide(FULL_GUIDE.id)).rejects.toThrow('unexpected body');
  });
});

describe('trimHttpsUrl', () => {
  it('Should keep an https address, without the space around it', () => {
    expect(trimHttpsUrl('  https://www.healthgateway.gov.bc.ca/path?x=1  ')).toBe(
      'https://www.healthgateway.gov.bc.ca/path?x=1',
    );
  });

  it.each([null, '', '   ', 'http://example.com', 'javascript:alert(1)', '/services', 'https://', 'not a url'])(
    'Should refuse %j',
    (value) => {
      expect(trimHttpsUrl(value)).toBeUndefined();
    },
  );
});
