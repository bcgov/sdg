import type { CallbackResult } from '@repo/auth';
import { describe, expect, it, vi } from 'vitest';

import { createCoreApiLogin } from './core-api-login.js';

const login: CallbackResult = {
  user: {
    issuer: 'https://idp.test',
    subject: 'subject',
    name: 'Jordan',
    email: null,
    emailVerified: false,
    username: null,
    claims: {},
  },
  tokens: { idToken: 'id-token', accessToken: 'access-token', refreshToken: null, expiresAt: null },
};

function loginAgainst(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  return createCoreApiLogin({ coreApiUrl: 'http://core-api.test', fetch: fetchMock })(login);
}

describe('createCoreApiLogin', () => {
  it("passes core-api's 403 reason on with the refusal (KTD15)", async () => {
    const refusal = Response.json(
      {
        statusCode: 403,
        error: 'Forbidden',
        message: 'The console is not enabled for this person',
        reason: 'self-service-not-enabled',
      },
      { status: 403 },
    );
    await expect(loginAgainst(refusal)).resolves.toEqual({ kind: 'refused', reason: 'self-service-not-enabled' });
  });

  it.each([
    ['a body without a reason', Response.json({ statusCode: 403, message: 'Forbidden' }, { status: 403 })],
    ['a non-JSON body', new Response('Forbidden', { status: 403 })],
    ['a non-string reason', Response.json({ statusCode: 403, reason: 42 }, { status: 403 })],
  ])('refuses without a reason for %s', async (_case, response) => {
    await expect(loginAgainst(response)).resolves.toEqual({ kind: 'refused', reason: undefined });
  });
});
