import { defineConfig, devices, test as base, type PlaywrightTestConfig } from '@playwright/test';

import { connectionLogFixture } from './connection-log.ts';
import { retryGateFixture } from './retry-gate.ts';

// Define the type for your custom configuration variable
export type E2ETestOptions = {
  clientURL: string;
  clientUsername: string;
  clientPassword: string;
};

// Extend the base test object to include your new option
export const test = base.extend<E2ETestOptions & { connectionLog: void; retryGate: void }>({
  clientURL: ['', { option: true }],
  clientUsername: ['', { option: true }],
  clientPassword: ['', { option: true }],
  // With E2E_CONNECTION_LOG set (CI sets it), every test logs its new connections and failed requests to that file.
  connectionLog: [connectionLogFixture, { auto: true }],
  // A retry first waits (on its own timeout, outside the test's) until the base URL answers again.
  retryGate: [retryGateFixture, { auto: true, timeout: 180_000 }],
});

export interface PlaywrightOptions {
  /** URL the app is served from; also used to wait for `webServer`. */
  baseURL: string;
  /** Command that starts the app under test, if Playwright should manage it. */
  webServer?: { command: string; cwd?: string; timeout?: number };
  /** Optional username for the client account to be used in tests. */
  clientUsername?: string;
  /** Optional password for the client account to be used in tests. */
  clientPassword?: string;
  /** Optional path to the saved auth state for `client-tests`. */
  storageState?: string;
  overrides?: PlaywrightTestConfig;
}

/** Playwright config for an app-level e2e suite in `./e2e`. */
export function definePlaywrightConfig({
  baseURL,
  webServer,
  clientUsername,
  clientPassword,
  storageState = './e2e/setup/client-auth.json',
  overrides = {},
}: PlaywrightOptions): PlaywrightTestConfig {
  const ci = Boolean(process.env['CI']);

  return defineConfig<E2ETestOptions>({
    testDir: './e2e',
    fullyParallel: true,
    forbidOnly: ci,
    retries: ci ? 2 : 0,
    ...(ci ? { workers: 1 } : {}),
    reporter: ci ? [['html', { open: 'never' }], ['github']] : [['html', { open: 'on-failure' }]],
    use: {
      baseURL,
      trace: 'on-first-retry',
      // One browser context per worker, reset between tests, so connections stay open from test to test: a fresh
      // context per test opens new TCP connections each time, and the Gold cluster drops a runner that opens too many.
      reuseContext: true,
    },
    projects: [
      {
        name: 'edge',
        testDir: './e2e/browsers',
        testMatch: 'edge.spec.ts',
        use: { ...devices['Desktop Edge'], channel: 'msedge' },
      },
      {
        name: 'mobile-chrome',
        testDir: './e2e/browsers',
        testMatch: 'mobile-chrome.spec.ts',
        use: { ...devices['Pixel 7'] },
      },
      {
        name: 'mobile-safari',
        testDir: './e2e/browsers',
        testMatch: 'mobile-safari.spec.ts',
        use: { ...devices['iPhone 14'] },
      },
      {
        name: 'safari',
        testDir: './e2e/browsers',
        testMatch: 'safari.spec.ts',
        use: { ...devices['Desktop Safari'] },
      },
      {
        name: 'chromium',
        testDir: './e2e',
        testIgnore: ['**/accessibility/**', '**/authenticated/**', '**/browsers/**', '**/layout/**'],
        use: { ...devices['Desktop Chrome'] },
      },
      { name: 'accessibility', testDir: './e2e/accessibility', use: { ...devices['Desktop Chrome'] } },
      {
        name: 'accessibility-authenticated',
        testDir: './e2e/authenticated/accessibility',
        use: {
          ...devices['Desktop Chrome'],
          storageState,
        },
      },
      { name: 'layout', testDir: './e2e/layout', use: { ...devices['Desktop Chrome'] } },
      {
        name: 'layout-authenticated',
        testDir: './e2e/authenticated/layout',
        use: {
          ...devices['Desktop Chrome'],
          storageState,
        },
      },
      {
        name: 'client-setup',
        testMatch: 'client.setup.ts',
        testDir: './e2e/setup',
        use: {
          clientURL: baseURL,
          clientUsername,
          clientPassword,
        },
      },
      {
        name: 'client-tests',
        testDir: './e2e/authenticated',
        testIgnore: '**/e2e/authenticated/layout/**',
        use: {
          ...devices['Desktop Chrome'],
          clientURL: baseURL,
          clientUsername,
          clientPassword,
          storageState,
        },
      },
      {
        name: 'load-setup',
        testMatch: 'load.setup.ts',
        testDir: './utils',
        use: {
          ...devices['Desktop Chrome'],
          clientURL: baseURL,
          clientUsername,
          clientPassword,
        },
      },
    ],
    ...(webServer ? { webServer: { ...webServer, url: baseURL, reuseExistingServer: !ci } } : {}),
    ...overrides,
  });
}
