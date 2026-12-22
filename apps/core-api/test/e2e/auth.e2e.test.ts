import { Controller, Get, UseGuards } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ConsoleGuard, PortalGuard } from '../../src/auth/audience.guards.js';
import { PrincipalsService } from '../../src/principals/principals.service.js';
import { createTestApp, type TestApp } from '../../src/testing/app.js';
import type { TestIdp } from '../../src/testing/idp.js';

/** Test-only routes in the portal and console audiences. */
@Controller({ path: 'portal/probe', version: '1' })
@UseGuards(PortalGuard)
class PortalProbeController {
  @Get()
  get(): { audience: string } {
    return { audience: 'portal' };
  }
}

@Controller({ path: 'console/probe', version: '1' })
@UseGuards(ConsoleGuard)
class ConsoleProbeController {
  @Get()
  get(): { audience: string } {
    return { audience: 'console' };
  }
}

const probes = [PortalProbeController, ConsoleProbeController];

describe('Authentication and audiences (R8, R9)', () => {
  let t: TestApp;

  const get = (path: string, token: string) => t.http().get(path).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    t = await createTestApp({ controllers: probes });
  });

  afterAll(() => t.close());

  beforeEach(() => t.idp.reset());

  it('Should admit a portal token to portal routes and a console token with the role to console routes', async () => {
    expect((await get('/api/v1/portal/probe', (await t.signInResident()).token)).body).toEqual({ audience: 'portal' });
    expect((await get('/api/v1/console/probe', (await t.signInConsoleAdmin()).token)).body).toEqual({
      audience: 'console',
    });
  });

  it('Should answer 403 to a portal token on a console route and a console token on a portal route', async () => {
    expect((await get('/api/v1/console/probe', await t.idp.portalToken())).status).toBe(403);
    expect((await get('/api/v1/portal/probe', (await t.signInConsoleAdmin()).token)).status).toBe(403);
  });

  it('Should refuse a console user with the Keycloak admin role but no console admin, at sign-in and on console routes (AE1)', async () => {
    // Another subject: the default console subject is granted console admin by the tests above.
    const token = await t.idp.consoleToken(['admin'], { sub: 'idir-no-role' });
    const signIn = await t.http().post('/internal/principals/login').set('Authorization', `Bearer ${token}`);
    expect(signIn.status).toBe(403);
    // Signing in grants console staff (R9); self_service is off, so the console is closed to them (KTD12).
    expect(signIn.body.reason).toBe('console-closed');
    expect(await t.app.get(PrincipalsService).findByIdentity(t.idp.issuer, 'idir-no-role')).toBeDefined();
    expect((await get('/api/v1/console/probe', token)).status).toBe(403);
  });

  it('Should answer 403 to a service account on person routes', async () => {
    const token = await t.idp.serviceAccountToken();
    expect((await get('/api/v1/portal/probe', token)).status).toBe(403);
    expect((await get('/api/v1/shared/me', token)).status).toBe(403);
  });

  it('Should answer 401 to a token from an unknown client, an expired token and no token', async () => {
    expect((await get('/api/v1/portal/probe', await t.idp.unknownClientToken())).status).toBe(401);
    const expired = await t.idp.idp.sign({ sub: 'resident-1', azp: 'sdg-portal' }, { expiresIn: '-5m' });
    expect((await get('/api/v1/portal/probe', expired)).status).toBe(401);
    expect((await t.http().get('/api/v1/shared/me')).status).toBe(401);
  });

  describe('GET /api/v1/shared/me', () => {
    it('Should return the principal of a signed-in portal or console user', async () => {
      const { token: portal } = await t.signInResident();
      const res = await get('/api/v1/shared/me', portal);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: expect.any(String), name: 'Ada Lovelace', email: 'ada@example.com' });

      const { token: admin } = await t.signInConsoleAdmin();
      const consoleMe = await get('/api/v1/shared/me', admin);
      expect(consoleMe.status).toBe(200);
      expect(consoleMe.body.id).not.toBe(res.body.id);
    });

    it('Should answer 401 for a resident who never signed in, who holds no role (KTD9)', async () => {
      expect((await get('/api/v1/shared/me', await t.idp.portalToken({ sub: 'stranger' }))).status).toBe(401);
    });
  });
});

describe('Signing keys unreachable (R10, AE8)', () => {
  let t: TestApp;
  let tokens: Record<'portal' | 'console', string>;

  beforeAll(async () => {
    // Before the first request, so no JWKS is cached.
    t = await createTestApp({ controllers: probes, prepareIdp: (idp: TestIdp) => (idp.idp.failJwks = true) });
    tokens = { portal: await t.idp.portalToken(), console: await t.idp.consoleToken([]) };
  });

  afterAll(() => t.close());

  it.each([
    ['POST', '/internal/principals/login', 'portal'],
    ['GET', '/api/v1/shared/me', 'portal'],
    ['GET', '/api/v1/portal/probe', 'portal'],
    ['GET', '/api/v1/console/probe', 'console'],
  ] as const)('Should answer 503 to %s %s', async (method, path, token) => {
    const request = method === 'POST' ? t.http().post(path) : t.http().get(path);
    const res = await request.set('Authorization', `Bearer ${tokens[token]}`);
    expect(res.status).toBe(503);
  });

  it('Should answer 503 when discovery fails too, and recover once Keycloak is back', async () => {
    t.idp.idp.failDiscovery = true;
    expect((await t.http().get('/api/v1/portal/probe').set('Authorization', `Bearer ${tokens.portal}`)).status).toBe(
      503,
    );
    t.idp.reset();
    await t.signInResident();
    expect((await t.http().get('/api/v1/portal/probe').set('Authorization', `Bearer ${tokens.portal}`)).status).toBe(
      200,
    );
  });
});
