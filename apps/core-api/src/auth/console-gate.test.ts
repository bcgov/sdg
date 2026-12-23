import { Logger } from '@nestjs/common';
import { featureFlagOverrides, featureFlags } from '@repo/database';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { FLAG_CACHE_TTL_MS, FlagCache } from '../feature-flags/flag-cache.service.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { createTestApp, type TestApp } from '../testing/app.js';
import { SELF_SERVICE_FLAG } from './console-gate.js';

const LOGIN = '/internal/principals/login';
const ME = '/api/v1/shared/me';
const FLAGS = '/api/v1/shared/flags';
const ADMINS = '/api/v1/console/admins';

const refusal = (reason: string) => expect.objectContaining({ statusCode: 403, reason });

describe('The console gate: staff, console admins and self_service (R9, R10, R11, KTD12)', () => {
  let t: TestApp;

  const get = (path: string, token?: string) => {
    const request = t.http().get(path);
    return token === undefined ? request : request.set('Authorization', `Bearer ${token}`);
  };
  const login = (token: string) => t.http().post(LOGIN).set('Authorization', `Bearer ${token}`);

  /** Sets the seeded flag in the table; `invalidate: false` leaves this pod's cached copy, as on another replica. */
  const setFlag = async (enabled: boolean, rolloutPct: number, { invalidate = true } = {}) => {
    await t.database.db
      .update(featureFlags)
      .set({ enabled, rolloutPct })
      .where(eq(featureFlags.key, SELF_SERVICE_FLAG));
    if (invalidate) t.app.get(FlagCache).invalidate();
  };
  const override = (userId: string, enabled: boolean) =>
    t.database.db.insert(featureFlagOverrides).values({ flagKey: SELF_SERVICE_FLAG, userId, enabled });

  /** A console user's token and principal, after one sign-in (which grants staff, whatever the gate answers). */
  const staffMember = async (sub: string) => {
    const token = await t.idp.consoleToken([], { sub });
    await login(token);
    const principal = await t.app.get(PrincipalsService).findByIdentity(t.idp.issuer, sub);
    if (principal === undefined) throw new Error(`No principal for ${sub}`);
    return { token, principalId: principal.id };
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    t.authz.available = true;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await t.database.db.delete(featureFlagOverrides);
    await setFlag(false, 0);
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should refuse a signed-in staff member with console-closed once the flag turns off and the cache expires (AE1)', async () => {
    const staff = await staffMember('idir-staff-closing');
    await setFlag(true, 100);
    expect((await get(ME, staff.token)).status).toBe(200);

    await setFlag(false, 100, { invalidate: false });
    expect((await get(ME, staff.token)).status).toBe(200);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + FLAG_CACHE_TTL_MS + 1);
    const res = await get(ME, staff.token);
    expect([res.status, res.body]).toEqual([403, refusal('console-closed')]);
  });

  it('Should admit Jordan by override at a 0% rollout and refuse other staff with self-service-not-enabled (AE2)', async () => {
    const jordan = await staffMember('idir-jordan');
    const other = await staffMember('idir-not-jordan');
    await setFlag(true, 0);
    await override(jordan.principalId, true);

    const [jordanLogin, otherLogin, jordanMe, otherMe] = await Promise.all([
      login(jordan.token),
      login(other.token),
      get(ME, jordan.token),
      get(ME, other.token),
    ]);
    expect(jordanLogin.status).toBe(200);
    expect([otherLogin.status, otherLogin.body]).toEqual([403, refusal('self-service-not-enabled')]);
    expect(jordanMe.status).toBe(200);
    expect([otherMe.status, otherMe.body]).toEqual([403, refusal('self-service-not-enabled')]);
  });

  it('Should refuse console-closed, not an override, while the flag is off (R10)', async () => {
    const staff = await staffMember('idir-override-while-off');
    await override(staff.principalId, true);
    const res = await get(ME, staff.token);
    expect([res.status, res.body]).toEqual([403, refusal('console-closed')]);
  });

  it('Should refuse admitted staff on an admin-only route with platform-admin-required (AE5, R11)', async () => {
    const staff = await staffMember('idir-staff-platform');
    await setFlag(true, 100);
    const res = await get(ADMINS, staff.token);
    expect([res.status, res.body]).toEqual([403, refusal('platform-admin-required')]);
  });

  it('Should serve /shared/me and /shared/flags to staff the flag is enabled for (KTD12)', async () => {
    const staff = await staffMember('idir-staff-shared');
    await setFlag(true, 100);
    const [me, flags] = await Promise.all([get(ME, staff.token), get(FLAGS, staff.token)]);
    expect([me.status, me.body]).toEqual([200, expect.objectContaining({ id: staff.principalId })]);
    expect([flags.status, flags.body]).toEqual([200, expect.objectContaining({ [SELF_SERVICE_FLAG]: true })]);
  });

  it('Should let console admins in whatever the flag says, and leave residents and anonymous callers as before', async () => {
    const admin = await t.signInConsoleAdmin({ sub: 'idir-admin-flag-off' });
    const resident = await t.signInResident({ sub: 'resident-gate' });
    const statuses = await Promise.all(
      [
        [ME, admin.token],
        [ADMINS, admin.token],
        [ME, resident.token],
        [FLAGS, resident.token],
        [FLAGS, undefined],
      ].map(async ([path, token]) => (await get(path!, token)).status),
    );
    expect(statuses).toEqual([200, 200, 200, 200, 200]);
  });

  it('Should answer console-admin-required to a console token holding no console role, on shared and admin routes', async () => {
    await setFlag(true, 100);
    const token = await t.idp.consoleToken([], { sub: 'idir-never-signed-in-gate' });
    const responses = await Promise.all([get(ME, token), get(ADMINS, token)]);
    expect(responses.map((res) => [res.status, res.body])).toEqual([
      [403, refusal('console-admin-required')],
      [403, refusal('console-admin-required')],
    ]);
  });

  it('Should answer 503 to staff while OpenFGA is unavailable', async () => {
    const staff = await staffMember('idir-staff-outage');
    await setFlag(true, 100);
    t.authz.available = false;
    expect((await get(ME, staff.token)).status).toBe(503);
  });
});
