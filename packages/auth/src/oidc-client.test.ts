import * as oidc from 'openid-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthError } from './errors.js';
import { createOidcClient } from './oidc-client.js';
import { CLIENT_ID, CLIENT_SECRET, startFakeIdp, type FakeIdp } from './test-support/fake-idp.js';
import type { OidcClient, OidcClientOptions } from './types.js';

const grantOverride = vi.hoisted(
  (): {
    fn?: (
      orig: typeof oidc.authorizationCodeGrant,
      ...args: Parameters<typeof oidc.authorizationCodeGrant>
    ) => ReturnType<typeof oidc.authorizationCodeGrant>;
  } => ({}),
);
const refreshOverride = vi.hoisted(
  (): {
    fn?: (
      orig: typeof oidc.refreshTokenGrant,
      ...args: Parameters<typeof oidc.refreshTokenGrant>
    ) => ReturnType<typeof oidc.refreshTokenGrant>;
  } => ({}),
);

vi.mock(import('openid-client'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    authorizationCodeGrant: (...args) =>
      grantOverride.fn
        ? grantOverride.fn(actual.authorizationCodeGrant, ...args)
        : actual.authorizationCodeGrant(...args),
    refreshTokenGrant: (...args) =>
      refreshOverride.fn ? refreshOverride.fn(actual.refreshTokenGrant, ...args) : actual.refreshTokenGrant(...args),
  };
});

const REDIRECT_URI = 'http://app.test/api/auth/callback';
const POST_LOGOUT_URI = 'http://app.test/';

let idp: FakeIdp;

beforeAll(async () => {
  idp = await startFakeIdp();
});
afterAll(() => idp.close());
beforeEach(() => {
  idp.discoveryRequests = 0;
  idp.failDiscovery = false;
  grantOverride.fn = undefined;
  refreshOverride.fn = undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function newClient(overrides: Partial<OidcClientOptions> = {}): OidcClient {
  return createOidcClient({
    issuerUrl: idp.issuer,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUri: REDIRECT_URI,
    postLogoutRedirectUri: POST_LOGOUT_URI,
    fetch: idp.fetch,
    ...overrides,
  });
}

/** The fake IdP's fetch, except that requests to `pathname` fail with `failure`. */
function failingAt(pathname: string, failure: unknown): OidcClientOptions['fetch'] {
  return (url, init) => (new URL(url).pathname === pathname ? Promise.reject(failure) : idp.fetch(url, init));
}

async function rejection(promise: Promise<unknown>): Promise<AuthError> {
  const error = await promise.then(
    () => expect.fail('expected a rejection'),
    (reason: unknown) => reason,
  );
  if (!(error instanceof AuthError)) throw new Error('expected an AuthError', { cause: error });
  return error;
}

/** Starts a login and returns a callback URL for a code the fake IdP will redeem. */
async function login(client: OidcClient, claims: Record<string, unknown> = {}, nonce?: string) {
  const { url, pending } = await client.createAuthorizationRequest('/after');
  const codeChallenge = url.searchParams.get('code_challenge') ?? '';
  const code = idp.issueCode({ nonce: nonce ?? pending.nonce, codeChallenge, claims: { sub: 'user-1', ...claims } });
  const callbackUrl = new URL(`${REDIRECT_URI}?code=${code}&state=${pending.state}`);
  return { pending, callbackUrl };
}

function withOverrides<T extends object>(target: T, overrides: Record<string, unknown>): T {
  const copy = { ...target };
  Object.assign(copy, overrides);
  return copy;
}

describe('createOidcClient', () => {
  describe('discovery', () => {
    it('is lazy and cached after success', async () => {
      const client = newClient();
      expect(idp.discoveryRequests).toBe(0);
      await client.discover();
      await client.discover();
      await client.createAuthorizationRequest('/');
      await client.buildEndSessionUrl(null);
      expect(idp.discoveryRequests).toBe(1);
    });
    it('retries after a failure and throws AuthError(discovery_failed)', async () => {
      const client = newClient();
      idp.failDiscovery = true;
      expect((await rejection(client.discover())).code).toBe('discovery_failed');
      expect((await rejection(client.createAuthorizationRequest('/'))).code).toBe('discovery_failed');
      expect(idp.discoveryRequests).toBe(2);
      idp.failDiscovery = false;
      await expect(client.discover()).resolves.toBeUndefined();
      expect(idp.discoveryRequests).toBe(3);
    });
    it('refuses plain http issuers', async () => {
      const error = await rejection(newClient({ issuerUrl: idp.issuer.replace('https:', 'http:') }).discover());
      expect(error.code).toBe('discovery_failed');
      expect(error.cause).toBeDefined();
      expect(idp.discoveryRequests).toBe(0);
    });
  });
  describe('createAuthorizationRequest', () => {
    it('builds an authorize URL with S256 PKCE, state, nonce, scopes and redirect_uri', async () => {
      const { url, pending } = await newClient().createAuthorizationRequest('/after');
      expect(`${url.origin}${url.pathname}`).toBe(`${idp.issuer}/auth`);
      const params = Object.fromEntries(url.searchParams);
      expect(params).toMatchObject({
        client_id: CLIENT_ID,
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: 'openid profile email',
        state: pending.state,
        nonce: pending.nonce,
        code_challenge_method: 'S256',
      });
      expect(params['code_challenge']).toMatch(/^[\w-]{43}$/);
      expect(params['code_challenge']).not.toBe(pending.codeVerifier);
      expect(url.searchParams.has('client_secret')).toBe(false);
      expect(pending.returnTo).toBe('/after');

      const custom = await newClient({ scopes: ['openid', 'roles'] }).createAuthorizationRequest('/');
      expect(custom.url.searchParams.get('scope')).toBe('openid roles');
    });
    it('returns a fresh state, nonce and code verifier each call', async () => {
      const client = newClient();
      const first = (await client.createAuthorizationRequest('/')).pending;
      const second = (await client.createAuthorizationRequest('/')).pending;
      expect(second.state).not.toBe(first.state);
      expect(second.nonce).not.toBe(first.nonce);
      expect(second.codeVerifier).not.toBe(first.codeVerifier);
      expect(first.codeVerifier.length).toBeGreaterThanOrEqual(43);
    });
  });
  describe('handleCallback', () => {
    it('returns the AuthUser and tokens for a valid code', async () => {
      const client = newClient();
      const { pending, callbackUrl } = await login(client, { name: 'Ada Lovelace', email: 'ada@example.com' });
      const before = Date.now();
      const { user, tokens } = await client.handleCallback(callbackUrl, pending);
      expect(user).toMatchObject({
        issuer: idp.issuer,
        subject: 'user-1',
        name: 'Ada Lovelace',
        email: 'ada@example.com',
      });
      expect(user.claims['nonce']).toBe(pending.nonce);
      expect(tokens).toMatchObject({ accessToken: 'access-token', refreshToken: 'refresh-token' });
      expect(tokens.idToken.split('.')).toHaveLength(3);
      expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 299_000);
      expect(tokens.refreshExpiresAt).toBe(tokens.obtainedAt! + 1_800_000);
    });
    it('throws AuthError(invalid_state) on a missing or mismatched state', async () => {
      const client = newClient();
      const { pending, callbackUrl } = await login(client);
      const missing = new URL(callbackUrl);
      missing.searchParams.delete('state');
      expect((await rejection(client.handleCallback(missing, pending))).code).toBe('invalid_state');
      const forged = new URL(callbackUrl);
      forged.searchParams.set('state', 'forged');
      expect((await rejection(client.handleCallback(forged, pending))).code).toBe('invalid_state');
      expect((await rejection(client.handleCallback(callbackUrl, { ...pending, state: '' }))).code).toBe(
        'invalid_state',
      );
    });
    it('throws AuthError(callback_failed) with detail for an IdP error parameter', async () => {
      const client = newClient();
      const { pending } = await client.createAuthorizationRequest('/');
      const url = new URL(`${REDIRECT_URI}?error=access_denied&error_description=nope&state=${pending.state}`);
      const error = await rejection(client.handleCallback(url, pending));
      expect(error.code).toBe('callback_failed');
      expect(error.detail).toBe('access_denied');
      expect(error.message).not.toContain('nope');
    });
    it('throws AuthError(callback_failed) for a nonce mismatch', async () => {
      const client = newClient();
      const { pending, callbackUrl } = await login(client, {}, 'other-nonce');
      const error = await rejection(client.handleCallback(callbackUrl, pending));
      expect(error.code).toBe('callback_failed');
      expect(error.cause).toBeDefined();
    });
    it('throws AuthError(callback_failed) for a wrong audience or a failed code exchange', async () => {
      const client = newClient();
      const wrongAud = await login(client, { aud: 'someone-else' });
      expect((await rejection(client.handleCallback(wrongAud.callbackUrl, wrongAud.pending))).code).toBe(
        'callback_failed',
      );
      const badVerifier = await login(client);
      const pending = { ...badVerifier.pending, codeVerifier: 'x'.repeat(43) };
      expect((await rejection(client.handleCallback(badVerifier.callbackUrl, pending))).code).toBe('callback_failed');
    });
  });
  describe('refresh', () => {
    const current = {
      idToken: 'previous.id.token',
      accessToken: 'old-access',
      refreshToken: 'unused',
      expiresAt: 0,
    };

    it('returns the new access and refresh tokens and keeps the previous ID token when none is sent', async () => {
      const refreshToken = idp.issueRefreshToken();
      const before = Date.now();
      const tokens = await newClient().refresh({ ...current, refreshToken });
      expect(tokens.idToken).toBe('previous.id.token');
      expect(tokens.accessToken).toMatch(/^refreshed-access-\d+$/);
      expect(tokens.refreshToken).toMatch(/^refreshed-refresh-\d+$/);
      expect(tokens.refreshToken).not.toBe(refreshToken);
      expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 299_000);
    });
    it("records when the tokens arrived and Keycloak's refresh_expires_in as refreshExpiresAt", async () => {
      const before = Date.now();
      const tokens = await newClient().refresh({ ...current, refreshToken: idp.issueRefreshToken() });
      expect(tokens.obtainedAt).toBeGreaterThanOrEqual(before);
      expect(tokens.refreshExpiresAt).toBe(tokens.obtainedAt! + 1_800_000);
    });
    it.each([
      ['0 (no idle limit)', 0],
      ['missing', undefined],
    ])('leaves refreshExpiresAt null when refresh_expires_in is %s', async (_case, refreshExpiresIn) => {
      idp.refreshExpiresIn = refreshExpiresIn;
      try {
        const tokens = await newClient().refresh({ ...current, refreshToken: idp.issueRefreshToken() });
        expect(tokens.refreshExpiresAt).toBeNull();
      } finally {
        idp.refreshExpiresIn = 1800;
      }
    });
    it('replaces the ID token when the response has one', async () => {
      const refreshToken = idp.issueRefreshToken({ idTokenClaims: { sub: 'user-1' } });
      const tokens = await newClient().refresh({ ...current, refreshToken });
      expect(tokens.idToken).not.toBe('previous.id.token');
      expect(tokens.idToken.split('.')).toHaveLength(3);
    });
    it('throws AuthError(refresh_failed) for a rejected or missing refresh token', async () => {
      const client = newClient();
      const used = idp.issueRefreshToken();
      await client.refresh({ ...current, refreshToken: used });
      const rejected = await rejection(client.refresh({ ...current, refreshToken: used }));
      expect(rejected.code).toBe('refresh_failed');
      expect(rejected.detail).toBe('invalid_grant');
      expect((await rejection(client.refresh({ ...current, refreshToken: null }))).code).toBe('refresh_failed');
    });
    it('throws AuthError(refresh_failed) without the invalid_grant detail when the IdP is unreachable', async () => {
      const client = newClient({ fetch: failingAt('/token', new TypeError('fetch failed')) });
      const unreachable = await rejection(client.refresh({ ...current, refreshToken: idp.issueRefreshToken() }));
      expect(unreachable.code).toBe('refresh_failed');
      expect(unreachable.detail).not.toBe('invalid_grant');
    });
  });
  describe('endSession', () => {
    const current = { idToken: 'id.token', accessToken: 'access', refreshToken: 'unused', expiresAt: null };

    it('posts the refresh token with the client credentials to the logout endpoint, ending the IdP session', async () => {
      const client = newClient();
      const refreshToken = idp.issueRefreshToken();
      await expect(client.endSession({ ...current, refreshToken })).resolves.toBeUndefined();
      const reused = await rejection(client.refresh({ ...current, refreshToken }));
      expect(reused.detail).toBe('invalid_grant');
    });
    it('throws AuthError(end_session_failed) when the IdP rejects the call or there is no refresh token', async () => {
      const client = newClient();
      const rejected = await rejection(client.endSession({ ...current, refreshToken: 'never-issued' }));
      expect(rejected.code).toBe('end_session_failed');
      expect(rejected.detail).toBe('invalid_grant');
      const wrongSecret = newClient({ clientSecret: 'wrong' });
      const unauthorized = await rejection(
        wrongSecret.endSession({ ...current, refreshToken: idp.issueRefreshToken() }),
      );
      expect(unauthorized.detail).toBe('invalid_client');
      const missing = await rejection(client.endSession({ ...current, refreshToken: null }));
      expect(missing.code).toBe('end_session_failed');
      expect(missing.detail).toBe('no refresh token');
    });
    it('gives up after 5 seconds, failing with AuthError(end_session_failed)', async () => {
      const timeout = vi.spyOn(AbortSignal, 'timeout');
      let signal: AbortSignal | null | undefined;
      const timedOut = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      const client = newClient({
        fetch: (url, init) => {
          if (new URL(url).pathname !== '/logout') return idp.fetch(url, init);
          signal = init.signal;
          return Promise.reject(timedOut);
        },
      });
      const failed = await rejection(client.endSession({ ...current, refreshToken: idp.issueRefreshToken() }));
      expect(failed.code).toBe('end_session_failed');
      expect(failed.cause).toBe(timedOut);
      expect(timeout).toHaveBeenCalledWith(5_000);
      expect(signal).toBe(timeout.mock.results.at(-1)?.value);
      timeout.mockRestore();
    });
    it('falls back to HTTP status when failed endSession response has no JSON error field', async () => {
      const client = newClient({
        fetch: (url, init) => {
          if (new URL(url).pathname !== '/logout') return idp.fetch(url, init);
          return Promise.resolve(new Response('Bad Gateway', { status: 502 }));
        },
      });
      const failed = await rejection(client.endSession({ ...current, refreshToken: idp.issueRefreshToken() }));
      expect(failed.code).toBe('end_session_failed');
      expect(failed.detail).toBe('HTTP 502');
    });
    it('throws AuthError(end_session_failed) when discovery has no end_session_endpoint', async () => {
      const client = newClient({
        fetch: async (url, init) => {
          const response = await idp.fetch(url, init);
          if (new URL(url).pathname !== '/.well-known/openid-configuration') return response;
          const raw: unknown = await response.json();
          if (typeof raw !== 'object' || raw === null) throw new Error('expected metadata object');
          const metadata = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'end_session_endpoint'));
          return Response.json(metadata);
        },
      });
      const failed = await rejection(client.endSession({ ...current, refreshToken: idp.issueRefreshToken() }));
      expect(failed.code).toBe('end_session_failed');
      expect(failed.detail).toBe('no end_session_endpoint');
    });
  });
  describe('buildEndSessionUrl', () => {
    it('includes client_id, post_logout_redirect_uri and id_token_hint', async () => {
      const client = newClient();
      const url = await client.buildEndSessionUrl('id.token.value');
      expect(`${url.origin}${url.pathname}`).toBe(`${idp.issuer}/logout`);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: CLIENT_ID,
        post_logout_redirect_uri: POST_LOGOUT_URI,
        id_token_hint: 'id.token.value',
      });
      expect((await client.buildEndSessionUrl(null)).searchParams.has('id_token_hint')).toBe(false);
    });
  });
  describe('defensive token and error branches', () => {
    it('throws AuthError(callback_failed) when token response has no id_token or claims, or non-client error', async () => {
      const client = newClient();
      const first = await login(client);

      grantOverride.fn = async (orig, ...args) => {
        const res = await orig(...args);
        return withOverrides(res, {
          id_token: undefined,
          expiresIn: () => res.expiresIn(),
          claims: () => res.claims(),
        });
      };
      const noIdToken = await rejection(client.handleCallback(first.callbackUrl, first.pending));
      expect(noIdToken.code).toBe('callback_failed');
      expect(noIdToken.detail).toBe('token response has no id_token');

      const second = await login(client);
      grantOverride.fn = async (orig, ...args) => {
        const res = await orig(...args);
        return withOverrides(res, {
          expiresIn: () => res.expiresIn(),
          claims: () => undefined,
        });
      };
      const noClaims = await rejection(client.handleCallback(second.callbackUrl, second.pending));
      expect(noClaims.code).toBe('callback_failed');
      expect(noClaims.detail).toBe('missing id_token claims');

      const third = await login(client);
      grantOverride.fn = async (orig, ...args) => {
        const res = await orig(...args);
        return withOverrides(res, {
          refresh_token: undefined,
          expiresIn: () => res.expiresIn(),
          claims: () => res.claims(),
        });
      };
      const noRefreshToken = await client.handleCallback(third.callbackUrl, third.pending);
      expect(noRefreshToken.tokens.refreshToken).toBeNull();

      const fourth = await login(client);
      grantOverride.fn = () => Promise.reject(new Error('unexpected callback error'));
      const unknownCallbackErr = await rejection(client.handleCallback(fourth.callbackUrl, fourth.pending));
      expect(unknownCallbackErr.code).toBe('callback_failed');
      expect(unknownCallbackErr.detail).toBeUndefined();
    });

    it('handles missing expiresIn, refresh_expires_in, and non-client refresh errors', async () => {
      const client = newClient();
      const current = { idToken: 'id', accessToken: 'a', refreshToken: idp.issueRefreshToken(), expiresAt: null };

      refreshOverride.fn = async (orig, ...args) => {
        const res = await orig(...args);
        return withOverrides(res, {
          expiresIn: () => undefined,
          refresh_expires_in: 60,
          claims: () => res.claims(),
        });
      };
      const withRefreshExpiry = await client.refresh(current);
      expect(withRefreshExpiry.expiresAt).toBeNull();
      expect(withRefreshExpiry.refreshExpiresAt).toEqual(expect.any(Number));

      const refreshToken2 = idp.issueRefreshToken();
      refreshOverride.fn = async (orig, ...args) => {
        const res = await orig(...args);
        return withOverrides(res, {
          refresh_token: undefined,
          expiresIn: () => 300,
          refresh_expires_in: 0,
          claims: () => res.claims(),
        });
      };
      const noRefreshExpiry = await client.refresh({ ...current, refreshToken: refreshToken2 });
      expect(noRefreshExpiry.expiresAt).toEqual(expect.any(Number));
      expect(noRefreshExpiry.refreshExpiresAt).toBeNull();
      expect(noRefreshExpiry.refreshToken).toBe(refreshToken2);

      refreshOverride.fn = () => Promise.reject(new AuthError('refresh_failed', { detail: 'custom' }));
      expect((await rejection(client.refresh(current))).detail).toBe('custom');

      refreshOverride.fn = () =>
        Promise.reject(Object.assign(new oidc.ClientError('invalid response'), { code: 'OAUTH_INVALID_RESPONSE' }));
      const clientRefreshErr = await rejection(client.refresh(current));
      expect(clientRefreshErr.code).toBe('refresh_failed');
      expect(clientRefreshErr.detail).toBe('OAUTH_INVALID_RESPONSE');

      refreshOverride.fn = () => Promise.reject(new Error('unexpected'));
      const unknownRefreshErr = await rejection(client.refresh(current));
      expect(unknownRefreshErr.code).toBe('refresh_failed');
      expect(unknownRefreshErr.detail).toBeUndefined();
    });

    it('uses global fetch for discovery and endSession when options.fetch is omitted', async () => {
      const originalFetch = globalThis.fetch;
      vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) =>
        typeof url === 'string' && !url.startsWith('http://127.0.0.1:')
          ? idp.fetch(url, init ?? {})
          : originalFetch(url, init),
      );
      const defaultClient = createOidcClient({
        issuerUrl: idp.issuer,
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
        redirectUri: REDIRECT_URI,
        postLogoutRedirectUri: POST_LOGOUT_URI,
      });
      const refreshToken = idp.issueRefreshToken();
      await expect(
        defaultClient.endSession({ idToken: 'id', accessToken: 'a', refreshToken, expiresAt: null }),
      ).resolves.toBeUndefined();
    });
  });
});
