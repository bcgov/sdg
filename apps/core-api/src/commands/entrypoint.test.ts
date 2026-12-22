import { afterEach, describe, expect, it, vi } from 'vitest';

import { consoleIo, errorMessage, exitOnUnhandledRejection } from './entrypoint.js';

describe('command entry points', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['an Error', new Error('connection refused'), 'connection refused'],
    ['a string', 'plain failure', 'plain failure'],
    ['a number', 42, '42'],
    ['undefined', undefined, 'undefined'],
  ])('Should describe %s thrown as its message or string', (_case, thrown, message) => {
    expect(errorMessage(thrown)).toBe(message);
  });

  it('Should log an unhandled rejection under the prefix and exit 1', () => {
    let handler: ((reason: unknown) => void) | undefined;
    const on = vi.spyOn(process, 'on').mockImplementation(((event: string, listener: (reason: unknown) => void) => {
      if (event === 'unhandledRejection') handler = listener;
      return process;
    }) as typeof process.on);
    const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    exitOnUnhandledRejection('core-api grant-admin');

    expect(on).toHaveBeenCalledWith('unhandledRejection', expect.any(Function));
    expect(exit).not.toHaveBeenCalled();
    expect(() => handler?.(new Error('OpenFGA hung up'))).toThrow('exit 1');
    expect(error).toHaveBeenCalledWith('core-api grant-admin: unhandled rejection', 'OpenFGA hung up');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('Should write out lines to stdout and err lines to stderr', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    consoleIo.out('a report line');
    consoleIo.err('a problem');

    expect(log).toHaveBeenCalledExactlyOnceWith('a report line');
    expect(error).toHaveBeenCalledExactlyOnceWith('a problem');
  });
});
