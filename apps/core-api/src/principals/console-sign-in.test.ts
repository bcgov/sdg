import { Logger } from '@nestjs/common';
import { identities, principalRoles, principals, roleAssignmentEvents } from '@repo/database';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { RoleAssignmentsService } from '../authz/role-assignments.service.js';
import { roleTuple } from '../authz/roles.js';
import { createTestApp, type TestApp } from '../testing/app.js';
import { deletePrincipals } from '../testing/database.js';

const LOGIN = '/internal/principals/login';

describe('POST /internal/principals/login for console users (R9, R10, KTD15)', () => {
  let t: TestApp;

  const login = (token: string) => t.http().post(LOGIN).set('Authorization', `Bearer ${token}`);
  const rowCounts = async () => ({
    principals: await t.database.db.$count(principals),
    identities: await t.database.db.$count(identities),
  });

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    t.authz.available = true;
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await Promise.all([deletePrincipals(t.database.db), t.database.db.delete(roleAssignmentEvents)]);
  });

  const grantRows = () => t.database.db.select().from(roleAssignmentEvents);
  /** Signs the default console subject in once (refused), then grants it console admin. */
  const makeConsoleAdmin = async () => {
    expect((await login(await t.idp.consoleToken([]))).status).toBe(403);
    const [identity] = await t.database.db.select().from(identities);
    await t.grantRole('console-admin', identity!.principalId);
  };

  it('Should answer 403 console-closed to a staff sign-in while self_service is off, even with the Keycloak admin role, and record the principal (AE1, R6)', async () => {
    const res = await login(await t.idp.consoleToken(['admin']));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      statusCode: 403,
      error: 'Forbidden',
      message: 'The console is not open to staff right now',
      reason: 'console-closed',
    });
    expect(await rowCounts()).toEqual({ principals: 1, identities: 1 });
    const [identity] = await t.database.db.select().from(identities);
    expect(identity).toMatchObject({ subject: 'idir-1', portalSignedInAt: null });
    expect(identity?.consoleSignedInAt).toBeInstanceOf(Date);
  });

  it('Should answer 200 to a console sign-in holding console admin in OpenFGA, with no Keycloak role', async () => {
    await makeConsoleAdmin();
    const res = await login(await t.idp.consoleToken([]));
    expect(res.status).toBe(200);
    const [identity] = await t.database.db.select().from(identities);
    expect(identity).toMatchObject({ principalId: res.body.principalId, subject: 'idir-1' });
  });

  it('Should grant console staff with the system actor at a first console sign-in (F1, R9)', async () => {
    expect((await login(await t.idp.consoleToken([]))).status).toBe(403);
    const [identity] = await t.database.db.select().from(identities);
    const principalId = identity!.principalId;
    expect(await grantRows()).toEqual([
      expect.objectContaining({
        subjectPrincipalId: principalId,
        relation: 'staff',
        objectType: 'console',
        objectId: 'sdg',
        action: 'grant',
        status: 'applied',
        actorKind: 'system',
      }),
    ]);
    expect(await t.database.db.select().from(principalRoles)).toEqual([
      expect.objectContaining({ principalId, role: 'console-staff', state: 'active', sync: 'synced' }),
    ]);
    expect(t.authz.has(roleTuple('console-staff', principalId))).toBe(true);
  });

  it('Should write no new history row at an existing staff member’s second sign-in (R9)', async () => {
    const token = await t.idp.consoleToken([]);
    expect((await login(token)).status).toBe(403);
    expect((await login(token)).status).toBe(403);
    expect(await grantRows()).toHaveLength(1);
  });

  it('Should let a console admin sign in while self_service is off (AE1)', async () => {
    await makeConsoleAdmin();
    const res = await login(await t.idp.consoleToken([]));
    expect(res.status).toBe(200);
    expect((await grantRows()).map((row) => row.relation).toSorted()).toEqual(['admin', 'staff']);
  });

  it('Should answer 503 to a console sign-in when the staff grant is still in progress after the second ask (KTD15)', async () => {
    const grant = vi.spyOn(t.app.get(RoleAssignmentsService), 'grant').mockResolvedValue({ outcome: 'in-progress' });
    expect((await login(await t.idp.consoleToken([]))).status).toBe(503);
    expect(grant).toHaveBeenCalledTimes(2);
    expect(grant).toHaveBeenCalledWith(expect.objectContaining({ role: 'console-staff', actor: { kind: 'system' } }));
  });

  it('Should answer 503 to a console sign-in when OpenFGA is unavailable, and still record the principal (AE3)', async () => {
    t.authz.available = false;
    const res = await login(await t.idp.consoleToken([]));
    expect(res.status).toBe(503);
    expect(await rowCounts()).toEqual({ principals: 1, identities: 1 });
    const [identity] = await t.database.db.select().from(identities);
    expect(identity?.consoleSignedInAt).toBeInstanceOf(Date);
  });

  it('Should sign a console admin in when OpenFGA refuses their staff grant, and answer 503 to a staff-only caller', async () => {
    await makeConsoleAdmin();
    const [identity] = await t.database.db.select().from(identities);
    const adminId = identity!.principalId;
    await t.database.db
      .delete(principalRoles)
      .where(and(eq(principalRoles.principalId, adminId), eq(principalRoles.role, 'console-staff')));
    await t.authz.write({ deletes: [roleTuple('console-staff', adminId)] });
    t.authz.queueWrites('refused', 'refused');

    expect((await login(await t.idp.consoleToken([]))).status).toBe(200);
    expect(await t.database.db.select().from(principalRoles).where(eq(principalRoles.role, 'console-staff'))).toEqual([
      expect.objectContaining({ principalId: adminId, state: 'active', sync: 'pending' }),
    ]);
    expect((await login(await t.idp.consoleToken([], { sub: 'idir-staff-only' }))).status).toBe(503);
  });

  it('Should record a console sign-in as console_signed_in_at only (R18)', async () => {
    await makeConsoleAdmin();
    expect((await login(await t.idp.consoleToken([]))).status).toBe(200);
    const [identity] = await t.database.db.select().from(identities);
    expect(identity?.consoleSignedInAt).toBeInstanceOf(Date);
    expect(identity?.portalSignedInAt).toBeNull();
  });
});
