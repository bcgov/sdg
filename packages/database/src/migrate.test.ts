import { afterEach, describe, expect, it, vi } from 'vitest';

import type { runMigrations } from './run-migrations.js';

const runMigrationsMock = vi.hoisted(() => vi.fn<typeof runMigrations>());

vi.mock(import('./run-migrations.js'), () => ({
  runMigrations: runMigrationsMock,
}));

describe('migrate CLI entrypoint', () => {
  const originalExitCode = process.exitCode;
  const originalDatabaseUrl = process.env['DATABASE_URL'];

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    process.exitCode = originalExitCode;
    if (originalDatabaseUrl === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = originalDatabaseUrl;
  });

  it('logs success when migrations complete', async () => {
    process.env['DATABASE_URL'] = 'postgres://localhost/test';
    runMigrationsMock.mockResolvedValueOnce();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(process, 'on').mockImplementation(() => process);

    await import('./migrate.js');

    expect(runMigrationsMock).toHaveBeenCalledWith('postgres://localhost/test');
    expect(log).toHaveBeenCalledWith('database migrate: all migrations applied');
    expect(process.exitCode).toBe(originalExitCode);
  });

  it('logs Error and non-Error failures and sets process.exitCode = 1', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'on').mockImplementation(() => process);

    runMigrationsMock.mockRejectedValueOnce(new Error('connection refused'));
    await import('./migrate.js');
    expect(errorSpy).toHaveBeenCalledWith('database migrate: connection refused');
    expect(process.exitCode).toBe(1);

    vi.resetModules();
    process.exitCode = originalExitCode;
    runMigrationsMock.mockRejectedValueOnce('raw failure');
    await import('./migrate.js');
    expect(errorSpy).toHaveBeenCalledWith('database migrate: raw failure');
    expect(process.exitCode).toBe(1);
  });

  it('registers unhandledRejection handler that logs Error or non-Error reason and exits', async () => {
    let handler: ((reason: unknown, promise: Promise<unknown>) => void) | undefined;
    vi.spyOn(process, 'on').mockImplementation((event, listener) => {
      if (event === 'unhandledRejection') handler = listener;
      return process;
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    runMigrationsMock.mockResolvedValueOnce();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await import('./migrate.js');

    expect(handler).toBeTypeOf('function');
    expect(() => handler?.(new Error('async boom'), Promise.resolve())).toThrow('process.exit');
    expect(errorSpy).toHaveBeenCalledWith('database migrate: unhandled rejection', 'async boom');
    expect(exitSpy).toHaveBeenCalledWith(1);

    expect(() => handler?.('raw reason', Promise.resolve())).toThrow('process.exit');
    expect(errorSpy).toHaveBeenCalledWith('database migrate: unhandled rejection', 'raw reason');
  });
});
