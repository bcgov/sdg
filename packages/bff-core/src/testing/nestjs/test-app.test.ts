import { Controller, Get, Module, type Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { bffEnvShape } from '../../env.js';
import { bffOptionsFromEnv } from '../../nestjs/bff-env-options.js';
import { BffModule } from '../../nestjs/bff.module.js';
import { createTestSessionDatabase } from '../../test-support/database.js';
import { json } from '../core-api-stub.js';
import { authorizeBff, bffTestEnv, bffTestKit, createBffTestApp, signInBff } from './test-app.js';

const APP_URL = 'http://app.test';
const CLAIMS = { sub: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' };

@Controller('probe')
class ExtraController {
  @Get()
  ok(): { ok: boolean } {
    return { ok: true };
  }
}

function buildAppModule(): Type {
  @Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: (env) => z.object(bffEnvShape('test-bff')).parse(env),
      }),
      BffModule.forRootAsync({
        useFactory: () => {
          const parsed = z.object(bffEnvShape('test-bff')).parse(process.env);
          return bffOptionsFromEnv((key) => parsed[key], {
            cookieName: 'portal.sid',
            keyInfo: 'portal-session-store',
            audiences: ['portal'],
          });
        },
      }),
    ],
  })
  class TestAppModule {}
  return TestAppModule;
}

describe('bffTestKit and test-app helpers', () => {
  it('boots the app with env restoration, extra controllers, and signs in via bffTestKit', async () => {
    const prevAppUrl = process.env['APP_URL'];
    process.env['APP_URL'] = 'http://previous.example';
    delete process.env['EXTRA_TEST_VAR'];

    const kit = bffTestKit({
      appUrl: APP_URL,
      env: bffTestEnv(APP_URL, 'portal_login'),
      loadAppModule: () => Promise.resolve(buildAppModule()),
      createDatabase: createTestSessionDatabase,
      swagger: { title: 'Test BFF', version: '1.0', description: 'Test BFF API' },
      cookieName: 'portal.sid',
      claims: CLAIMS,
    });

    const t = await kit.createTestApp({
      controllers: [ExtraController],
      env: { EXTRA_TEST_VAR: '1' },
    });

    try {
      expect(process.env['APP_URL']).toBe(APP_URL);
      expect(process.env['EXTRA_TEST_VAR']).toBe('1');
      expect((await t.http().get('/api/probe')).body).toEqual({ ok: true });

      const signedIn = await kit.signIn(t, '/dashboard');
      expect(signedIn.res.headers['location']).toBe('/dashboard');
      expect((await signedIn.agent.get('/api/auth/me')).status).toBe(200);

      const query = await kit.authorize(t, t.http());
      expect(query['code']).toEqual(expect.any(String));
      expect(query['state']).toEqual(expect.any(String));
    } finally {
      await t.close();
      expect(process.env['APP_URL']).toBe('http://previous.example');
      expect(process.env['EXTRA_TEST_VAR']).toBeUndefined();
      if (prevAppUrl === undefined) delete process.env['APP_URL'];
      else process.env['APP_URL'] = prevAppUrl;
    }
  }, 60_000);

  it('handles defaults, signInBff failures, and authorizeBff fallback branches', async () => {
    const t = await createBffTestApp({
      appUrl: APP_URL,
      env: bffTestEnv(APP_URL, 'portal_login'),
      loadAppModule: () => Promise.resolve(buildAppModule()),
      createDatabase: createTestSessionDatabase,
      swagger: { title: 'Test BFF', version: '1.0', description: 'Test BFF API' },
    });

    try {
      // signInBff throws when callback does not redirect 302 with session cookie
      t.coreApi.respond = json(403, { message: 'Forbidden' });
      await expect(signInBff(t, { cookieName: 'portal.sid', claims: CLAIMS })).rejects.toThrow('sign-in failed: 302');

      // signInBff with a different cookieName throws even on 302
      t.coreApi.reset();
      await expect(signInBff(t, { cookieName: 'other.sid', claims: CLAIMS })).rejects.toThrow('sign-in failed: 302');

      // signInBff when callback has no location header uses '' fallback
      const httpSpy = vi.spyOn(t, 'http').mockReturnValueOnce(
        Object.assign(Object.create(null), {
          get: (path: string) =>
            path === '/api/auth/login'
              ? {
                  query: () =>
                    Promise.resolve({
                      headers: { location: 'https://idp.test/auth?nonce=n&code_challenge=c&state=s' },
                    }),
                }
              : { query: () => Promise.resolve({ status: 500, headers: {} }) },
        }),
      );
      await expect(signInBff(t, { cookieName: 'portal.sid', claims: CLAIMS })).rejects.toThrow('sign-in failed: 500 ');
      httpSpy.mockRestore();

      // authorizeBff handles location without search params and missing location header
      const bareAgent = Object.assign(Object.create(null), {
        get: () => ({ query: () => Promise.resolve({ headers: { location: 'https://idp.test/auth' } }) }),
      });
      await expect(authorizeBff(t, bareAgent, CLAIMS)).resolves.toEqual({
        code: expect.any(String),
        state: '',
      });

      const missingLocationAgent = Object.assign(Object.create(null), {
        get: () => ({ query: () => Promise.resolve({ headers: {} }) }),
      });
      await expect(authorizeBff(t, missingLocationAgent, CLAIMS)).rejects.toThrow(/Invalid URL/);
    } finally {
      await t.close();
    }
  }, 60_000);
});
