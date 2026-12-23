import { createHmac } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '../../src/testing/app.js';
import { PORTAL_CLIENT_ID } from '../../src/testing/idp.js';
import { CALLER_KINDS, concretePath, entryPath, expectationFor, ROUTE_MATRIX, splitRoute } from './route-matrix.js';
import {
  type CallerTokens,
  hasNoData,
  inBatches,
  prepareCallers,
  send,
  UNREGISTERED_CLIENT,
} from './support/callers.js';

/** Negative authorization (SDG-766): the same refusals however the request is shaped. */

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** One route per guard that refuses callers, for the token variants. */
const TOKEN_ROUTES = [
  'GET /api/v1/shared/flags',
  'GET /api/v1/shared/me',
  'GET /api/v1/portal/profile',
  'GET /api/v1/console/feature-flags',
  'POST /internal/principals/login',
  'GET /api/v1/gateway/me',
] as const;

const base64url = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An HS256 signature with a key of the caller's choosing: core-api accepts asymmetric algorithms only. */
const hmac = (head: string, body: string): string =>
  createHmac('sha256', 'not-the-issuer-key').update(`${head}.${body}`).digest('base64url');

function decodePart(token: string, index: number): Record<string, unknown> {
  const part = token.split('.')[index] ?? '';
  const decoded: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  if (typeof decoded !== 'object' || decoded === null) throw new Error('Not a JWT part');
  return { ...decoded };
}

/** Tokens core-api must refuse with 401, each built from a valid portal token or the fake IdP. */
async function invalidTokens(t: TestApp): Promise<Record<string, string>> {
  const valid = await t.idp.portalToken({ sub: 'variant-resident' });
  const [header = '', payload = '', signature = ''] = valid.split('.');
  const claims = decodePart(valid, 1);
  const now = Math.floor(Date.now() / 1000);
  const hsHeader = base64url({ ...decodePart(valid, 0), alg: 'HS256' });
  return {
    expired: await t.idp.idp.sign({ sub: 'variant-resident', azp: PORTAL_CLIENT_ID }, { expiresIn: '-5m' }),
    'not yet valid': await t.idp.idp.sign({ sub: 'variant-resident', azp: PORTAL_CLIENT_ID, nbf: now + 3600 }),
    'wrong issuer': await t.idp.idp.sign(
      { sub: 'variant-resident', azp: PORTAL_CLIENT_ID },
      { issuer: 'https://issuer.invalid/realms/standard' },
    ),
    'tampered payload': `${header}.${base64url({ ...claims, sub: 'someone-else' })}.${signature}`,
    'tampered signature': `${header}.${payload}.${signature.slice(0, -4)}AAAA`,
    'alg none': `${base64url({ alg: 'none', typ: 'JWT' })}.${payload}.`,
    'HMAC-signed': `${hsHeader}.${payload}.${hmac(hsHeader, payload)}`,
    'unknown client': await t.idp.unknownClientToken(),
    'not a JWT': 'not-a-jwt',
  };
}

/** Whether a matrix route of this method matches the concrete path through its `:param` segments. */
function matchesAnotherRoute(method: string, path: string): boolean {
  return ROUTE_MATRIX.some((entry) => {
    const route = splitRoute(entry.route);
    const pattern = new RegExp(`^${route.path.replaceAll(/:\w+/g, '[^/]+')}$`);
    return route.method === method && pattern.test(path);
  });
}

/** One request and the refusal it must get. */
interface Case {
  readonly label: string;
  readonly method: string;
  readonly path: string;
  readonly token: string | undefined;
  readonly expected: number;
}

/** Sends the cases, returning `[label, status, carries no data]` as they are and as they must be. */
async function refusals(t: TestApp, cases: readonly Case[]): Promise<{ actual: unknown[]; expected: unknown[] }> {
  const responses = await inBatches(cases, ({ method, path, token }) => send(t, method, path, token));
  return {
    actual: responses.map((res, i) => [cases[i]!.label, res.status, hasNoData(res.body)]),
    expected: cases.map(({ label, expected }) => [label, expected, true]),
  };
}

/** For tests that send most of the matrix, hundreds of requests or more, on a busy machine. */
const MATRIX_TIMEOUT_MS = 30_000;

/** Each matrix route with one caller kind it refuses, and the refusal. */
const DENIALS = ROUTE_MATRIX.flatMap((entry) =>
  CALLER_KINDS.flatMap((caller) => {
    const expected = expectationFor(entry, caller);
    return expected === 'ok' ? [] : [{ entry, caller, expected }];
  }),
);

describe('Negative authorization variants (SDG-766)', () => {
  let t: TestApp;
  let tokens: CallerTokens;

  beforeAll(async () => {
    t = await createTestApp();
    ({ tokens } = await prepareCallers(t));
  });

  afterAll(() => t.close());

  it(
    'Should refuse a trailing slash and different casing as it refuses the route itself',
    async () => {
      const cases = DENIALS.flatMap(({ entry, caller, expected }) => {
        const { method } = splitRoute(entry.route);
        const concrete = entryPath(entry);
        return [`${concrete}/`, concrete.toUpperCase()].map((variant) => ({
          label: `${caller} ${method} ${variant}`,
          method,
          path: variant,
          token: tokens[caller],
          expected,
        }));
      });
      const { actual, expected } = await refusals(t, cases);
      expect(actual).toEqual(expected);
    },
    MATRIX_TIMEOUT_MS,
  );

  it('Should refuse HEAD on a GET route as it refuses GET', async () => {
    const cases = DENIALS.filter(({ entry }) => splitRoute(entry.route).method === 'GET').map(
      ({ entry, caller, expected }) => {
        const path = entryPath(entry);
        return { label: `${caller} HEAD ${path}`, method: 'HEAD', path, token: tokens[caller], expected };
      },
    );
    const { actual, expected } = await refusals(t, cases);
    expect(actual).toEqual(expected);
  });

  it(
    'Should answer 404 to a method a path does not register, for every caller',
    async () => {
      const byPath = new Map<string, Set<string>>();
      for (const entry of ROUTE_MATRIX) {
        const { method, path } = splitRoute(entry.route);
        byPath.set(path, (byPath.get(path) ?? new Set()).add(method));
      }
      const cases = [...byPath].flatMap(([path, registered]) => {
        const concrete = concretePath(path);
        // e.g. DELETE …/service-clients/history is DELETE …/service-clients/:clientId, checked by the matrix test.
        const unrouted = METHODS.filter((m) => !registered.has(m) && !matchesAnotherRoute(m, concrete));
        return unrouted.flatMap((method) =>
          CALLER_KINDS.map((caller) => ({
            label: `${caller} ${method} ${path}`,
            method,
            path: concrete,
            token: tokens[caller],
            expected: 404,
          })),
        );
      });
      const { actual, expected } = await refusals(t, cases);
      expect(actual).toEqual(expected);
    },
    MATRIX_TIMEOUT_MS,
  );

  it('Should answer 401 with no data to an invalid token on every kind of route', async () => {
    const invalid = Object.entries(await invalidTokens(t));
    const cases = TOKEN_ROUTES.flatMap((route) => {
      const { method, path } = splitRoute(route);
      return invalid.map(([name, token]) => ({ label: `${name} on ${route}`, method, path, token, expected: 401 }));
    });
    const { actual, expected } = await refusals(t, cases);
    expect(actual).toEqual(expected);
  });

  it('Should answer 403 to a service account whose client is not registered', async () => {
    const token = await t.idp.serviceAccountToken(UNREGISTERED_CLIENT);
    const { actual, expected } = await refusals(t, [
      { label: 'unregistered client', method: 'GET', path: '/api/v1/gateway/me', token, expected: 403 },
    ]);
    expect(actual).toEqual(expected);
  });
});
