import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { bffEnvShape, type BffEnv } from '../env.js';
import { bffOptionsFromEnv } from './bff-env-options.js';

describe('bffOptionsFromEnv', () => {
  it('maps BffEnv settings and BffIdentity into BffModuleOptions', () => {
    const values: BffEnv = z.object(bffEnvShape('portal-api')).parse({
      APP_URL: 'https://portal.example.com',
      DATABASE_URL: 'postgres://user:pass@localhost:5432/portal',
      SESSION_SECRET: 'secret-at-least-32-characters-long',
      SESSION_TTL_SECONDS: 1800,
      KEYCLOAK_ISSUER_URL: 'https://idp.example.com/realms/main',
      KEYCLOAK_CLIENT_ID: 'portal-client',
      KEYCLOAK_CLIENT_SECRET: 'client-secret',
      CORE_API_URL: 'http://core-api:3000',
    });
    const keysRead: (keyof BffEnv)[] = [];
    const env = <K extends keyof BffEnv>(key: K): BffEnv[K] => {
      keysRead.push(key);
      return values[key];
    };

    const options = bffOptionsFromEnv(env, {
      cookieName: 'portal.sid',
      keyInfo: 'portal-session-v1',
      audiences: ['portal'],
    });

    expect(options).toEqual({
      appUrl: values.APP_URL,
      databaseUrl: values.DATABASE_URL,
      session: {
        cookieName: 'portal.sid',
        secret: values.SESSION_SECRET,
        keyInfo: 'portal-session-v1',
        ttlSeconds: 1800,
      },
      oidc: {
        issuerUrl: values.KEYCLOAK_ISSUER_URL,
        clientId: values.KEYCLOAK_CLIENT_ID,
        clientSecret: values.KEYCLOAK_CLIENT_SECRET,
      },
      coreApiUrl: values.CORE_API_URL,
      audiences: ['portal'],
    });
    expect(keysRead).toEqual([
      'APP_URL',
      'DATABASE_URL',
      'SESSION_SECRET',
      'SESSION_TTL_SECONDS',
      'KEYCLOAK_ISSUER_URL',
      'KEYCLOAK_CLIENT_ID',
      'KEYCLOAK_CLIENT_SECRET',
      'CORE_API_URL',
    ]);
  });
});
