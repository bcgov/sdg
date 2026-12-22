import { configDefaults, defineConfig } from 'vitest/config';

// core-api's suite against a real OpenFGA and Postgres (KTD15): `pnpm --filter core-api test:openfga`, which starts
// throwaway services through test/openfga/with-services.sh. Not matched by the root `apps/*/vitest.config.ts` projects
// glob, and test/openfga/ is excluded from vitest.config.ts, so `pnpm test` and `pnpm test:all` never need OpenFGA.
export default defineConfig({
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    name: 'core-api-openfga',
    globals: true,
    environment: 'node',
    include: ['test/openfga/**/*.test.ts'],
    exclude: configDefaults.exclude,
    // Files share one OpenFGA and count its stores, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
