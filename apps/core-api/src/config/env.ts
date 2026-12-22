import { baseUrl, blankAsMissing, createEnvValidator, serviceEnvShape, urlWithProtocol } from '@repo/server-core';
import { z } from 'zod';

const clientId = z.string().regex(/^[A-Za-z0-9._-]+$/, 'Must be a Keycloak client id');

/** Postgres, as the core login: core-api's main process and `authz-setup` both need it. */
const databaseShape = { DATABASE_URL: urlWithProtocol(['postgres:', 'postgresql:']) };

/** OpenFGA, the authority for roles; only core-api holds the key (sent as a bearer token). */
const openfgaShape = {
  OPENFGA_API_URL: baseUrl(['http:', 'https:']),
  OPENFGA_PRESHARED_KEY: z.preprocess(blankAsMissing, z.string()),
};

export const envSchema = z
  .object({
    ...serviceEnvShape('core-api'),
    ...databaseShape,
    ...openfgaShape,
    KEYCLOAK_ISSUER_URL: baseUrl(['https:']),
    /** The portal (BCSC) client: its person tokens reach portal and shared routes. */
    PORTAL_CLIENT_ID: clientId,
    /** The console (IDIR) client. Optional until console-api exists: unset, no console-client token is accepted. */
    CONSOLE_CLIENT_ID: z.preprocess(blankAsMissing, clientId.optional()),
  })
  .refine((env) => env.CONSOLE_CLIENT_ID !== env.PORTAL_CLIENT_ID, {
    path: ['CONSOLE_CLIENT_ID'],
    message: 'Must differ from PORTAL_CLIENT_ID',
  });

export type Env = z.infer<typeof envSchema>;

/** `@nestjs/config` validate hook: parses `process.env` (plus any .env file) into a typed `Env`. */
export const validateEnv: (raw: Record<string, unknown>) => Env = createEnvValidator(envSchema);

/**
 * What `authz-setup` needs, and nothing else: compose runs it with only these three, while the chart passes core-api's
 * whole environment.
 */
export const authzSetupEnvSchema = z.object({ ...databaseShape, ...openfgaShape });

export type AuthzSetupEnv = z.infer<typeof authzSetupEnvSchema>;

/** Parses `process.env` for `authz-setup`; errors name the invalid keys, never their values. */
export const validateAuthzSetupEnv: (raw: Record<string, unknown>) => AuthzSetupEnv =
  createEnvValidator(authzSetupEnvSchema);
