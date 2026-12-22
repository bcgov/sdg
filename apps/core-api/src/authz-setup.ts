import { createDatabase } from '@repo/database';

import { loadAuthzModel } from './authz/model.js';
import { runAuthzSetup } from './authz/setup.js';
import { validateAuthzSetupEnv } from './config/env.js';

// Leaves one OpenFGA store holding the bundled model and records its ids in core.openfga_store (KTD3). Runs before
// core-api starts: compose's authz-setup service, the chart's initContainer. Exits non-zero on any failure.

const PREFIX = 'core-api authz-setup';
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

process.on('unhandledRejection', (reason) => {
  console.error(`${PREFIX}: unhandled rejection`, message(reason));
  process.exit(1);
});

try {
  const env = validateAuthzSetupEnv(process.env);
  // The Nest build copies apps/core-api/authz/ to dist/authz/, beside this file.
  const model = await loadAuthzModel(new URL('./authz/', import.meta.url));
  const db = createDatabase(env.DATABASE_URL, {
    onIdleClientError: (error) => console.error(`${PREFIX}: idle Postgres client error`, error.message),
  });
  try {
    const result = await runAuthzSetup({
      db,
      fetch: (url, init) => fetch(url, init),
      apiUrl: env.OPENFGA_API_URL,
      presharedKey: env.OPENFGA_PRESHARED_KEY,
      model,
      log: (line) => console.log(`${PREFIX}: ${line}`),
    });
    console.log(
      `${PREFIX}: done (${result === 'up-to-date' ? 'model already up to date, OpenFGA not contacted' : result})`,
    );
  } finally {
    await db.$client.end();
  }
} catch (error) {
  console.error(`${PREFIX}: ${message(error)}`);
  process.exitCode = 1;
}
