import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { roleTuple } from '../../src/authz/roles.js';
import { createTestApp, type TestApp } from '../../src/testing/app.js';
import { seedResidentWithoutRole, send, snapshotCore } from './support/callers.js';

const CONSOLE_ROUTE = '/api/v1/console/feature-flags';
const ME = '/api/v1/shared/me';
const PROFILE = '/api/v1/portal/profile';
const FLAGS = '/api/v1/shared/flags';

const CONSOLE_ADMIN_REQUIRED = {
  statusCode: 403,
  error: 'Forbidden',
  message: 'Console admin is required',
  reason: 'console-admin-required',
};
const PLATFORM_ADMIN_REQUIRED = {
  ...CONSOLE_ADMIN_REQUIRED,
  message: 'Platform admin is required',
  reason: 'platform-admin-required',
};
const CONSOLE_CLOSED = {
  ...CONSOLE_ADMIN_REQUIRED,
  message: 'The console is not open to staff right now',
  reason: 'console-closed',
};

describe('Role guards on OpenFGA (KTD9, R4, R5, R12)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(() => {
    t.idp.reset();
    t.authz.available = true;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should refuse a Keycloak admin without console admin in OpenFGA as staff, on admin and shared routes (AE1, KTD12)', async () => {
    const token = await t.idp.consoleToken(['admin'], { sub: 'idir-keycloak-admin' });
    // Signing in records the principal and grants console staff; self_service is off, so it is refused.
    expect((await send(t, 'POST', '/internal/principals/login', token)).status).toBe(403);

    const before = await snapshotCore(t);
    const expected = [
      [CONSOLE_ROUTE, PLATFORM_ADMIN_REQUIRED],
      [ME, CONSOLE_CLOSED],
    ] as const;
    for (const [path, body] of expected) {
      // oxlint-disable-next-line no-await-in-loop -- two requests, compared one by one.
      const res = await send(t, 'GET', path, token);
      expect([path, res.status, res.body]).toEqual([path, 403, body]);
    }
    expect(await snapshotCore(t)).toEqual(before);
  });

  it('Should refuse an admin’s very next console request once their admin is revoked (AE6)', async () => {
    const revoked = await t.signInConsoleAdmin({ sub: 'idir-revoked' });
    const other = await t.signInConsoleAdmin({ sub: 'idir-other' });
    expect((await send(t, 'GET', CONSOLE_ROUTE, revoked.token)).status).toBe(200);

    const result = await t.roles.revoke({
      role: 'console-admin',
      principalId: revoked.principalId,
      actor: { kind: 'principal', principalId: other.principalId, name: 'Ada Lovelace' },
      reason: 'Left the team',
    });
    expect(result.outcome).toBe('changed');

    const [consoleRes, meRes] = await Promise.all([
      send(t, 'GET', CONSOLE_ROUTE, revoked.token),
      send(t, 'GET', ME, revoked.token),
    ]);
    // They keep the console staff their sign-in granted (R9): refused as staff, in place on an admin route (KTD12).
    expect([consoleRes.status, consoleRes.body]).toEqual([403, PLATFORM_ADMIN_REQUIRED]);
    expect([meRes.status, meRes.body]).toEqual([403, CONSOLE_CLOSED]);
    expect((await send(t, 'GET', CONSOLE_ROUTE, other.token)).status).toBe(200);
  });

  it('Should answer 401 to a resident with no portal-user grant, and admit them once signed in (AE2)', async () => {
    // Signed in before the release: a principal, but no role in OpenFGA and no grant in the history.
    await seedResidentWithoutRole(t, 'resident-before-release');
    const token = await t.idp.portalToken({ sub: 'resident-before-release' });
    expect((await send(t, 'GET', PROFILE, token)).status).toBe(401);
    expect((await send(t, 'GET', ME, token)).status).toBe(401);

    await t.signInResident({ sub: 'resident-before-release' });
    expect((await send(t, 'GET', PROFILE, token)).status).toBe(200);
  });

  it('Should answer 503, not 401, to a resident whose applied grant’s tuple is gone from OpenFGA', async () => {
    const { token, principalId } = await t.signInResident({ sub: 'resident-tuple-gone' });
    expect((await send(t, 'GET', PROFILE, token)).status).toBe(200);
    await t.authz.write({ deletes: [roleTuple('portal-user', principalId)] });

    expect((await send(t, 'GET', PROFILE, token)).status).toBe(503);
    expect((await send(t, 'GET', ME, token)).status).toBe(503);
  });

  it('Should answer 503 to console and portal tokens while OpenFGA is unavailable, and still serve anonymous flags (AE3)', async () => {
    const admin = await t.signInConsoleAdmin({ sub: 'idir-outage' });
    const resident = await t.signInResident({ sub: 'resident-outage' });
    t.authz.available = false;

    const statuses = await Promise.all(
      [
        [CONSOLE_ROUTE, admin.token],
        [ME, admin.token],
        [PROFILE, resident.token],
        [ME, resident.token],
        [FLAGS, resident.token],
      ].map(async ([path, token]) => [path, (await send(t, 'GET', path!, token)).status]),
    );
    expect(statuses).toEqual([
      [CONSOLE_ROUTE, 503],
      [ME, 503],
      [PROFILE, 503],
      [ME, 503],
      [FLAGS, 503],
    ]);

    const calls = t.authz.calls.length;
    expect((await send(t, 'GET', FLAGS, undefined)).status).toBe(200);
    expect(t.authz.calls.length).toBe(calls);
  });

  it('Should treat a verified token whose identity has no principal as lacking the role: 403 console, 401 portal', async () => {
    const staff = await t.idp.consoleToken([], { sub: 'idir-never-signed-in' });
    const resident = await t.idp.portalToken({ sub: 'resident-never-signed-in' });
    const consoleRes = await send(t, 'GET', CONSOLE_ROUTE, staff);
    expect([consoleRes.status, consoleRes.body]).toEqual([403, CONSOLE_ADMIN_REQUIRED]);
    expect((await send(t, 'GET', PROFILE, resident)).status).toBe(401);
  });
});
