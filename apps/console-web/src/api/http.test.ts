import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiErrorKind, apiRequest, ORIGIN_REFUSAL_MESSAGE } from './http';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
});

async function failure(response: Response | Error): Promise<ApiError> {
  if (response instanceof Error) fetchMock.mockRejectedValue(response);
  else fetchMock.mockResolvedValue(response);
  const error: unknown = await apiRequest('/api/v1/console/service-clients').catch((caught: unknown) => caught);
  if (!(error instanceof ApiError)) throw new Error(`expected an ApiError, got ${String(error)}`);
  return error;
}

const refusedFields = async (fields: unknown) =>
  (await failure(Response.json({ statusCode: 409, message: 'why', reason: 'name-taken', fields }, { status: 409 })))
    .fields;

describe('apiRequest', () => {
  describe('requests', () => {
    it('sends same-origin GETs that accept JSON and resolves the parsed body', async () => {
      fetchMock.mockResolvedValue(Response.json([{ clientId: 'a' }]));
      await expect(apiRequest('/api/v1/console/service-clients')).resolves.toEqual([{ clientId: 'a' }]);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe('/api/v1/console/service-clients');
      expect(init).toMatchObject({
        method: 'GET',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      });
      expect(init?.body).toBeUndefined();
    });

    it('sends a JSON body with its content type', async () => {
      fetchMock.mockResolvedValue(Response.json({ clientId: 'a' }, { status: 201 }));
      await apiRequest('/api/v1/console/service-clients', {
        method: 'POST',
        body: { clientId: 'a', displayName: 'A' },
      });
      const [, init] = fetchMock.mock.calls[0]!;
      expect(init?.method).toBe('POST');
      expect(init?.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' });
      expect(init?.body).toBe('{"clientId":"a","displayName":"A"}');
    });

    it.each(['PATCH', 'PUT'] as const)('Should send a %s with its JSON body (KTD8)', async (method) => {
      fetchMock.mockResolvedValue(Response.json({ key: 'hello_world', enabled: true }));
      await expect(
        apiRequest('/api/v1/console/feature-flags/hello_world', { method, body: { enabled: true } }),
      ).resolves.toEqual({ key: 'hello_world', enabled: true });
      const [, init] = fetchMock.mock.calls[0]!;
      expect(init).toMatchObject({
        method,
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: '{"enabled":true}',
      });
    });

    it.each([
      ['PATCH', 404, 'not-found'],
      ['PUT', 400, 'invalid'],
    ] as const)('Should read a refused %s (%i) as %s (KTD8)', async (method, status, kind) => {
      fetchMock.mockResolvedValue(Response.json({ statusCode: status, message: 'why' }, { status }));
      const error: unknown = await apiRequest('/x', { method, body: {} }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ kind, status, reasons: ['why'] });
    });

    it('resolves undefined for a 204 and reads every body', async () => {
      const response = new Response(null, { status: 204 });
      fetchMock.mockResolvedValue(response);
      await expect(apiRequest('/x', { method: 'DELETE' })).resolves.toBeUndefined();
      const refused = Response.json({ statusCode: 503 }, { status: 503 });
      fetchMock.mockResolvedValue(refused);
      await expect(apiRequest('/x')).rejects.toBeInstanceOf(ApiError);
      // An unread body leaves the request open in Chromium.
      expect(refused.bodyUsed).toBe(true);
    });
  });

  describe('refusals (R32)', () => {
    it('reads 401 as the session ending', async () => {
      expect((await failure(Response.json({ statusCode: 401, message: 'Unauthorized' }, { status: 401 }))).kind).toBe(
        'session-ended',
      );
    });

    it.each([502, 503, 504])('reads %i as unavailable', async (status) => {
      expect((await failure(new Response('down', { status }))).kind).toBe('unavailable');
    });

    it('reads a network failure as unavailable and keeps the cause', async () => {
      const cause = new TypeError('Failed to fetch');
      const error = await failure(cause);
      expect(error.kind).toBe('unavailable');
      expect(error.status).toBeUndefined();
      expect(error.cause).toBe(cause);
    });

    it("reads core-api's 403 console-admin-required as not authorized (KTD10)", async () => {
      const refusal = Response.json(
        { statusCode: 403, error: 'Forbidden', message: 'Console admin is required', reason: 'console-admin-required' },
        { status: 403 },
      );
      expect(await failure(refusal)).toMatchObject({ kind: 'not-authorized', reason: 'console-admin-required' });
    });

    it.each(['self-service-not-enabled', 'console-closed'])(
      "reads core-api's 403 %s as not authorized, with its reason (KTD12)",
      async (reason) => {
        const refusal = Response.json(
          { statusCode: 403, error: 'Forbidden', message: 'The console is not open', reason },
          { status: 403 },
        );
        expect(await failure(refusal)).toMatchObject({ kind: 'not-authorized', reason });
      },
    );

    it("reads core-api's 403 platform-admin-required as forbidden, shown in place (R11)", async () => {
      const refusal = Response.json(
        {
          statusCode: 403,
          error: 'Forbidden',
          message: 'Platform admin is required',
          reason: 'platform-admin-required',
        },
        { status: 403 },
      );
      expect(await failure(refusal)).toMatchObject({ kind: 'forbidden', reason: 'platform-admin-required' });
    });

    it("reads core-api's 403 self-revoke as forbidden, with its reason (KTD10)", async () => {
      const refusal = Response.json(
        { statusCode: 403, error: 'Forbidden', message: 'You cannot revoke your own admin', reason: 'self-revoke' },
        { status: 403 },
      );
      expect(await failure(refusal)).toMatchObject({
        kind: 'forbidden',
        reason: 'self-revoke',
        reasons: ['You cannot revoke your own admin'],
      });
    });

    it("reads core-api's 403 with no reason as forbidden, not as a missing role (KTD10)", async () => {
      const refusal = Response.json({ statusCode: 403, message: 'Forbidden' }, { status: 403 });
      expect(await failure(refusal)).toMatchObject({ kind: 'forbidden', reason: undefined });
    });

    it("keeps a 409's reason (KTD10)", async () => {
      const refusal = Response.json(
        { statusCode: 409, error: 'Conflict', message: 'busy', reason: 'change-in-progress' },
        { status: 409 },
      );
      expect(await failure(refusal)).toMatchObject({ kind: 'conflict', reason: 'change-in-progress' });
    });

    it("exposes a 409's services, those that block archiving a workspace (KTD11)", async () => {
      const services = [
        { id: 'a1', name: 'Fishing licence' },
        { id: 'b2', name: 'Rent supplement' },
      ];
      const reason = 'workspace-has-published-services';
      const error = await failure(
        Response.json({ statusCode: 409, message: 'why', reason, services }, { status: 409 }),
      );
      expect(error).toMatchObject({ kind: 'conflict', reason, services });
      expect(error.missing).toBeUndefined();
    });

    it("exposes a 400's missing properties (KTD11)", async () => {
      const reason = 'service-incomplete';
      const missing = ['description', 'processingTime'];
      const error = await failure(Response.json({ statusCode: 400, message: 'why', reason, missing }, { status: 400 }));
      expect(error).toMatchObject({ kind: 'invalid', reason, missing });
      expect(error.services).toBeUndefined();
    });

    it("exposes a refusal's message for each field it names", async () => {
      expect(await refusedFields({ prefLabel: 'Taken' })).toEqual({ prefLabel: 'Taken' });
      expect(await refusedFields({ prefLabel: 1 })).toBeUndefined();
      expect(await refusedFields(null)).toBeUndefined();
    });

    it.each([
      ['no list', undefined, undefined],
      ['a value that is not a list', 'description', { id: 'a1', name: 'Fishing licence' }],
      ['null', null, null],
      ['a list with one malformed item', ['description', 1], [{ id: 'a1', name: 'Fishing licence' }, { id: 'b2' }]],
      ['a list holding null', [null], [null]],
    ])('exposes neither missing nor services from %s (KTD11)', async (_case, missing, services) => {
      const error = await failure(
        Response.json({ statusCode: 409, message: 'why', missing, services }, { status: 409 }),
      );
      expect(error).toMatchObject({ kind: 'conflict', reasons: ['why'] });
      expect(error.missing).toBeUndefined();
      expect(error.services).toBeUndefined();
    });

    it("reads the origin guard's 403 as blocked, not as a missing role", async () => {
      const refusal = Response.json(
        { statusCode: 403, message: ORIGIN_REFUSAL_MESSAGE, error: 'Forbidden' },
        { status: 403 },
      );
      expect(ORIGIN_REFUSAL_MESSAGE).toBe('Cross-origin request refused');
      expect((await failure(refusal)).kind).toBe('blocked');
    });

    it('reads a 403 without a Nest body (the edge WAF) as blocked', async () => {
      expect((await failure(new Response('<html>403 Forbidden</html>', { status: 403 }))).kind).toBe('blocked');
    });

    it("keeps a 400's validation issues as reasons", async () => {
      const error = await failure(
        Response.json(
          { statusCode: 400, message: ['clientId: Must be a Keycloak client id'], error: 'Bad Request' },
          { status: 400 },
        ),
      );
      expect(error.kind).toBe('invalid');
      expect(error.reasons).toEqual(['clientId: Must be a Keycloak client id']);
    });

    it('ignores non-string, non-array message fields when collecting reasons (line 54)', async () => {
      const error = await failure(Response.json({ statusCode: 400, message: 123 }, { status: 400 }));
      expect(error.kind).toBe('invalid');
      expect(error.reasons).toEqual([]);
    });

    it.each([
      [404, 'not-found'],
      [409, 'conflict'],
      [500, 'unexpected'],
    ])('reads %i as %s with the message as its reason', async (status, kind) => {
      const error = await failure(Response.json({ statusCode: status, message: 'why' }, { status }));
      expect(error).toMatchObject({ kind, status, reasons: ['why'] });
    });
  });

  it('apiErrorKind reads anything other than an ApiError as unexpected', () => {
    expect(apiErrorKind(new ApiError('conflict', 409))).toBe('conflict');
    expect(apiErrorKind(new Error('boom'))).toBe('unexpected');
  });
});
