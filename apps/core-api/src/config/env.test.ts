import { EnvValidationError } from '@repo/server-core';
import { describe, expect, it } from 'vitest';

import { validateAuthzSetupEnv, validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://core:core@localhost:5432/portal',
  KEYCLOAK_ISSUER_URL: 'https://keycloak.example.com/realms/standard/',
  PORTAL_CLIENT_ID: 'sdg-portal-1234',
  OPENFGA_API_URL: 'http://openfga:8080/',
  OPENFGA_PRESHARED_KEY: 'fga-key-secret',
};

function errorOf(
  raw: Record<string, unknown>,
  validate: (raw: Record<string, unknown>) => unknown = validateEnv,
): EnvValidationError {
  try {
    validate(raw);
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('expected validateEnv to throw');
}

describe('core-api env', () => {
  it('Should parse a Phase 1 env without a console client and apply defaults', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(3000);
    expect(env.OTEL_SERVICE_NAME).toBe('core-api');
    expect(env.KEYCLOAK_ISSUER_URL).toBe('https://keycloak.example.com/realms/standard');
    expect(env.CONSOLE_CLIENT_ID).toBeUndefined();
    expect(validateEnv({ ...valid, CONSOLE_CLIENT_ID: '' }).CONSOLE_CLIENT_ID).toBeUndefined();
  });

  it('Should accept a console client id', () => {
    expect(validateEnv({ ...valid, CONSOLE_CLIENT_ID: 'sdg-console-5678' }).CONSOLE_CLIENT_ID).toBe('sdg-console-5678');
  });

  it('Should reject a console client id equal to the portal client id', () => {
    expect(errorOf({ ...valid, CONSOLE_CLIENT_ID: valid.PORTAL_CLIENT_ID }).keys).toEqual(['CONSOLE_CLIENT_ID']);
  });

  it('Should require the portal client, an https issuer and a postgres URL', () => {
    expect(errorOf({ ...valid, PORTAL_CLIENT_ID: undefined }).keys).toEqual(['PORTAL_CLIENT_ID']);
    expect(errorOf({ ...valid, PORTAL_CLIENT_ID: 'has space' }).keys).toEqual(['PORTAL_CLIENT_ID']);
    expect(errorOf({ ...valid, KEYCLOAK_ISSUER_URL: 'http://keycloak.example.com' }).keys).toEqual([
      'KEYCLOAK_ISSUER_URL',
    ]);
    expect(errorOf({ ...valid, DATABASE_URL: 'mysql://core:hunter2@db/portal' }).message).not.toContain('hunter2');
  });

  it('Should require the OpenFGA URL and a non-blank preshared key, and never echo the key', () => {
    expect(validateEnv(valid).OPENFGA_API_URL).toBe('http://openfga:8080');
    expect(errorOf({ ...valid, OPENFGA_API_URL: undefined }).keys).toEqual(['OPENFGA_API_URL']);
    expect(errorOf({ ...valid, OPENFGA_API_URL: 'grpc://openfga:8081' }).keys).toEqual(['OPENFGA_API_URL']);
    expect(errorOf({ ...valid, OPENFGA_PRESHARED_KEY: undefined }).keys).toEqual(['OPENFGA_PRESHARED_KEY']);
    expect(errorOf({ ...valid, OPENFGA_PRESHARED_KEY: '  ' }).keys).toEqual(['OPENFGA_PRESHARED_KEY']);
    expect(errorOf({ ...valid, OPENFGA_API_URL: 'ftp://x' }).message).not.toContain('fga-key-secret');
  });
});

describe('authz-setup env', () => {
  const setupEnv = {
    DATABASE_URL: valid.DATABASE_URL,
    OPENFGA_API_URL: valid.OPENFGA_API_URL,
    OPENFGA_PRESHARED_KEY: valid.OPENFGA_PRESHARED_KEY,
  };

  it('Should accept the three keys compose passes, without Keycloak settings', () => {
    expect(validateAuthzSetupEnv(setupEnv)).toEqual({ ...setupEnv, OPENFGA_API_URL: 'http://openfga:8080' });
  });

  it('Should require each of the three keys', () => {
    for (const key of Object.keys(setupEnv)) {
      expect(errorOf({ ...setupEnv, [key]: undefined }, validateAuthzSetupEnv).keys).toEqual([key]);
    }
  });
});
