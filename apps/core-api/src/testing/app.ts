import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureApp } from '@repo/server-core/nestjs';
import supertest from 'supertest';
import { vi } from 'vitest';

import { AUTH_FETCH } from '../auth/auth.module.js';
import { AUTHZ_CLIENT } from '../authz/authz-client.token.js';
import { RoleAssignmentsService } from '../authz/role-assignments.service.js';
import type { RoleName } from '../authz/roles.js';
import { swaggerOptions } from '../openapi/swagger-options.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { createTestDatabase, type TestDatabase } from './database.js';
import { FakeAuthzClient, TEST_GRANT_ACTOR } from './fake-openfga.js';
import { CONSOLE_CLIENT_ID, PORTAL_CLIENT_ID, startTestIdp, tokenSubject, type TestIdp } from './idp.js';

export interface TestApp {
  app: NestExpressApplication;
  http: () => supertest.Agent;
  idp: TestIdp;
  database: TestDatabase;
  /** The in-memory OpenFGA behind `AUTHZ_CLIENT`: `available = false` makes every check unavailable. */
  authz: FakeAuthzClient;
  /** The real `RoleAssignmentsService` over `authz`: grants and revokes write history rows as in production. */
  roles: RoleAssignmentsService;
  /** Grants the role to the principal through `roles` (bootstrap actor); fails the test unless it is now held. */
  grantRole: (role: RoleName, principalId: string) => Promise<void>;
  /**
   * Signs a console user in (`/internal/principals/login`) and grants console admin: the token of a console admin.
   * `claims` override the token's (e.g. `sub`).
   */
  signInConsoleAdmin: (claims?: Record<string, unknown>) => Promise<SignedIn>;
  /** Signs a resident in and makes sure they hold portal user: the token of a portal user. */
  signInResident: (claims?: Record<string, unknown>) => Promise<SignedIn>;
  close: () => Promise<void>;
}

export interface SignedIn {
  token: string;
  principalId: string;
}

export interface TestAppOptions {
  /** Extra controllers mounted on the real AppModule (e.g. probes behind the portal and console guards). */
  controllers?: Type[];
  /** Env overrides on top of the test env. */
  env?: Record<string, string>;
  /** Runs before the app starts, e.g. to make the JWKS unreachable before anything caches it. */
  prepareIdp?: (idp: TestIdp) => void;
}

type RoleHelpers = Pick<TestApp, 'roles' | 'grantRole' | 'signInConsoleAdmin' | 'signInResident'>;

/** Grants through the real `RoleAssignmentsService`, and sign-ins through the login route that end holding a role. */
function roleHelpers(app: NestExpressApplication, idp: TestIdp, http: () => supertest.Agent): RoleHelpers {
  const roles = app.get(RoleAssignmentsService);
  const grantRole = async (role: RoleName, principalId: string) => {
    const result = await roles.grant({ role, principalId, actor: TEST_GRANT_ACTOR, reason: 'Test setup' });
    if (result.outcome !== 'changed' && result.outcome !== 'unchanged') {
      throw new Error(`Granting ${role} to ${principalId}: ${result.outcome}`);
    }
  };
  /** Signs in through the login route; a refusal (403) still records the principal, which is then looked up. */
  const signIn = async (token: string): Promise<string> => {
    const res = await http().post('/internal/principals/login').set('Authorization', `Bearer ${token}`);
    if (res.status !== 200 && res.status !== 403) throw new Error(`Sign-in: ${res.status} ${JSON.stringify(res.body)}`);
    const subject = tokenSubject(token) ?? '';
    const principal = await app.get(PrincipalsService).findByIdentity(idp.issuer, subject);
    if (principal === undefined) throw new Error(`Sign-in recorded no principal for ${subject}`);
    return principal.id;
  };
  const signInAs = async (role: RoleName, token: string): Promise<SignedIn> => {
    const principalId = await signIn(token);
    await grantRole(role, principalId);
    return { token, principalId };
  };
  return {
    roles,
    grantRole,
    // The Keycloak `admin` role only lets the login route admit the token until sign-in checks OpenFGA instead.
    signInConsoleAdmin: async (claims = {}) => signInAs('console-admin', await idp.consoleToken(['admin'], claims)),
    signInResident: async (claims = {}) => signInAs('portal-user', await idp.portalToken(claims)),
  };
}

/**
 * The real AppModule and HTTP conventions, with Postgres swapped for PGlite (real migrations), Keycloak for the
 * `@repo/auth` fake IdP plus a userinfo endpoint (`startTestIdp`), and OpenFGA for the in-memory `FakeAuthzClient`
 * (KTD15), which starts with no roles: sign callers in with `signInConsoleAdmin` / `signInResident`.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const idp = await startTestIdp();
  options.prepareIdp?.(idp);
  const env = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://core:core@localhost:5432/portal_test',
    KEYCLOAK_ISSUER_URL: idp.issuer,
    PORTAL_CLIENT_ID,
    CONSOLE_CLIENT_ID,
    OPENFGA_API_URL: 'http://openfga.test:8080',
    OPENFGA_PRESHARED_KEY: 'test-key',
    ...options.env,
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  // ConfigModule.forRoot reads the environment when the module is defined, so import after stubbing.
  const { AppModule, UNPREFIXED_ROUTES } = await import('../app.module.js');
  const database = await createTestDatabase();
  const authz = new FakeAuthzClient();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: options.controllers ?? [] })
    .overrideProvider(getDrizzleToken())
    .useValue(database.db)
    .overrideProvider(AUTH_FETCH)
    .useValue(idp.fetch)
    .overrideProvider(AUTHZ_CLIENT)
    .useValue(authz)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app, { swagger: swaggerOptions, unprefixed: UNPREFIXED_ROUTES });
  await app.init();

  const http = () => supertest.agent(app.getHttpServer());

  return {
    app,
    http,
    idp,
    database,
    authz,
    ...roleHelpers(app, idp, http),
    close: async () => {
      await app.close();
      await Promise.all([database.close(), idp.close()]);
      vi.unstubAllEnvs();
    },
  };
}
