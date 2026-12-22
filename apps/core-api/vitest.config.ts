import { defineNodeTestConfig } from '@repo/vitest-config';
import { configDefaults } from 'vitest/config';

export default defineNodeTestConfig({
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    name: 'core-api',
    globals: true,
    environment: 'node',
    hookTimeout: 60_000,
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    // The real-OpenFGA suite runs on its own: vitest.openfga.config.ts (`pnpm test:openfga`).
    exclude: [...configDefaults.exclude, 'test/openfga/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/instrumentation.ts', 'src/testing/*.ts'],
      reportOnFailure: true,
    },
  },
});
