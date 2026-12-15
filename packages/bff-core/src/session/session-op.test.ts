import type { Request } from 'express';
import { describe, expect, it } from 'vitest';

import { sessionOp } from './session-op.js';

function requestWithOp(op: 'save' | 'regenerate' | 'destroy', result?: unknown): Request {
  return Object.assign(Object.create(null), {
    session: {
      [op]: (callback: (err?: unknown) => void) => callback(result),
    },
  });
}

describe('sessionOp', () => {
  it('resolves when the session callback receives no error', async () => {
    await expect(sessionOp(requestWithOp('save'), 'save')).resolves.toBeUndefined();
  });

  it('rejects with the same Error instance when callback receives an Error', async () => {
    const failure = new Error('store unavailable');
    await expect(sessionOp(requestWithOp('regenerate', failure), 'regenerate')).rejects.toBe(failure);
  });

  it('wraps non-Error callback failures in a descriptive Error with cause', async () => {
    const caught = await sessionOp(requestWithOp('destroy', 'boom'), 'destroy').catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(Error);
    expect(caught).toMatchObject({ message: 'Session destroy failed', cause: 'boom' });
  });
});
