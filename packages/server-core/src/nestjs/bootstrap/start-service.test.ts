import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger as PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startService } from './start-service.js';

@Module({})
class EmptyModule {}

class ExitCalled extends Error {}

const swagger = { title: 'Probe', description: 'startService tests', version: '0.0.0' };

/** Stops startService at NestFactory.create: these tests check what it asks Nest for, not a running server. */
function stubBootstrap() {
  vi.spyOn(process, 'on').mockReturnValue(process);
  return {
    create: vi.spyOn(NestFactory, 'create').mockRejectedValue(new Error('create stopped by the test')),
    fatal: vi.spyOn(Logger.prototype, 'fatal').mockImplementation(() => undefined),
    exit: vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new ExitCalled(`exit ${String(code)}`);
    }),
  };
}

describe('startService', () => {
  let spies: ReturnType<typeof stubBootstrap>;

  beforeEach(() => {
    spies = stubBootstrap();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('buffers bootstrap logs and leaves the raw body off by default', async () => {
    await expect(startService(EmptyModule, { serviceName: 'probe', swagger })).rejects.toThrow('exit 1');
    expect(spies.create).toHaveBeenCalledWith(EmptyModule, { bufferLogs: true, rawBody: false });
  });

  it('keeps the raw body when asked, for a forwarder that relays bodies byte for byte', async () => {
    await expect(startService(EmptyModule, { serviceName: 'probe', swagger, rawBody: true })).rejects.toThrow('exit 1');
    expect(spies.create).toHaveBeenCalledWith(EmptyModule, { bufferLogs: true, rawBody: true });
  });

  it('logs a failed start as fatal with its cause and exits non-zero', async () => {
    await expect(startService(EmptyModule, { serviceName: 'probe', swagger })).rejects.toThrow(ExitCalled);
    expect(spies.fatal).toHaveBeenCalledWith(
      expect.stringContaining('Failed to start probe: Error: create stopped by the test'),
    );
    expect(spies.exit).toHaveBeenCalledWith(1);
  });

  it('logs stackless Error and non-Error fatal values', async () => {
    const stackless = new Error('no stack');
    stackless.stack = undefined;
    spies.create.mockRejectedValueOnce(stackless);
    await expect(startService(EmptyModule, { serviceName: 'probe', swagger })).rejects.toThrow(ExitCalled);
    expect(spies.fatal).toHaveBeenCalledWith('Failed to start probe: no stack');

    spies.create.mockRejectedValueOnce('raw error');
    await expect(startService(EmptyModule, { serviceName: 'probe', swagger })).rejects.toThrow(ExitCalled);
    expect(spies.fatal).toHaveBeenCalledWith('Failed to start probe: raw error');
  });

  it('configures the app and listens on PORT when NestFactory.create succeeds', async () => {
    const pinoLogger = Object.create(null);
    const config = {
      get: vi.fn<(key: string) => unknown>((key) => {
        if (key === 'PORT') return 4321;
        if (key === 'TRUST_PROXY') return false;
        return 'production';
      }),
    };
    const useLogger = vi.fn<() => void>();
    const listen = vi.fn<(port: number) => Promise<void>>().mockResolvedValue(undefined);
    const fakeApp: NestExpressApplication = Object.assign(Object.create(null), {
      useLogger,
      get: vi.fn<(token: unknown) => unknown>((token) => (token === PinoLogger ? pinoLogger : config)),
      disable: vi.fn<() => void>(),
      use: vi.fn<() => void>(),
      setGlobalPrefix: vi.fn<() => void>(),
      enableVersioning: vi.fn<() => void>(),
      useGlobalPipes: vi.fn<() => void>(),
      enableShutdownHooks: vi.fn<() => void>(),
      listen,
    });
    spies.create.mockResolvedValueOnce(fakeApp);
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    await startService(EmptyModule, { serviceName: 'probe', swagger });

    expect(useLogger).toHaveBeenCalledWith(pinoLogger);
    expect(listen).toHaveBeenCalledWith(4321);
    expect(logSpy).toHaveBeenCalledWith('probe listening on port 4321');
  });
});
