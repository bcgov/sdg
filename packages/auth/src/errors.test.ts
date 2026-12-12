import { describe, expect, it } from 'vitest';

import { AuthError, isAuthError } from './errors.js';

describe('AuthError', () => {
  it('constructs with generic message, code, and default empty options', () => {
    const error = new AuthError('invalid_state');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AuthError);
    expect(error.name).toBe('AuthError');
    expect(error.code).toBe('invalid_state');
    expect(error.message).toBe('Authorization state is missing or does not match');
    expect(error.detail).toBeUndefined();
    expect(error.cause).toBeUndefined();
  });

  it('preserves detail and cause when provided', () => {
    const cause = new Error('upstream failure');
    const error = new AuthError('callback_failed', { detail: 'access_denied', cause });

    expect(error.code).toBe('callback_failed');
    expect(error.message).toBe('Authorization callback failed');
    expect(error.detail).toBe('access_denied');
    expect(error.cause).toBe(cause);
  });

  it('narrows AuthError instances with isAuthError', () => {
    expect(isAuthError(new AuthError('refresh_failed'))).toBe(true);
    expect(isAuthError(new Error('plain'))).toBe(false);
    expect(isAuthError(null)).toBe(false);
    expect(isAuthError({ code: 'refresh_failed' })).toBe(false);
  });
});
