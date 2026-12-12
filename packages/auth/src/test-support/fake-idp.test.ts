import { createHash } from 'node:crypto';
import * as http from 'node:http';
import { Socket } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLIENT_ID, CLIENT_SECRET, startFakeIdp, type FakeIdp } from './fake-idp.js';

const httpOverride = vi.hoisted(
  (): {
    address?: () => ReturnType<http.Server['address']>;
    captureListener?: (listener: http.RequestListener) => void;
  } => ({}),
);

vi.mock(import('node:http'), async (importOriginal) => {
  const actual = await importOriginal();
  const wrappedCreateServer: typeof actual.createServer = (
    optionsOrListener?: http.ServerOptions | http.RequestListener,
    requestListener?: http.RequestListener,
  ) => {
    const listener = typeof optionsOrListener === 'function' ? optionsOrListener : requestListener;
    if (listener) httpOverride.captureListener?.(listener);
    const server =
      typeof optionsOrListener === 'function'
        ? actual.createServer(optionsOrListener)
        : actual.createServer(optionsOrListener ?? {}, requestListener);
    if (httpOverride.address) {
      server.address = httpOverride.address;
    }
    return server;
  };
  return {
    ...actual,
    createServer: wrappedCreateServer,
  };
});

function s256(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const raw: unknown = await response.json();
  if (typeof raw !== 'object' || raw === null) throw new Error('expected JSON object');
  return Object.fromEntries(Object.entries(raw));
}

describe('startFakeIdp', () => {
  let idp: FakeIdp;

  beforeAll(async () => {
    idp = await startFakeIdp();
  });

  afterAll(async () => {
    await idp.close();
  });

  beforeEach(() => {
    httpOverride.address = undefined;
    httpOverride.captureListener = undefined;
  });

  it('routes issuer requests to the loopback server and rejects other origins', async () => {
    await expect(idp.fetch('https://other.example/.well-known/openid-configuration', {})).rejects.toThrow(
      'fake idp: unexpected request to https://other.example/.well-known/openid-configuration',
    );

    const response = await idp.fetch(`${idp.issuer}/.well-known/openid-configuration`, {});
    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body['issuer']).toBe(idp.issuer);
    expect(idp.discoveryRequests).toBeGreaterThanOrEqual(1);
  });

  it('serves 500 for discovery and jwks when failure flags are set, and 404 for unknown routes', async () => {
    idp.failDiscovery = true;
    expect((await idp.fetch(`${idp.issuer}/.well-known/openid-configuration`, {})).status).toBe(500);
    idp.failDiscovery = false;

    expect((await idp.fetch(`${idp.issuer}/jwks`, {})).status).toBe(200);
    idp.failJwks = true;
    expect((await idp.fetch(`${idp.issuer}/jwks`, {})).status).toBe(500);
    idp.failJwks = false;

    expect((await idp.fetch(`${idp.issuer}/unknown`, {})).status).toBe(404);
    expect((await idp.fetch(`${idp.issuer}/token`, { method: 'GET' })).status).toBe(404);
    expect((await idp.fetch(`${idp.issuer}/logout`, { method: 'GET' })).status).toBe(404);
  });

  it('handles authorization_code token exchange, client auth, PKCE, and refreshExpiresIn', async () => {
    const verifier = 'verifier-value-for-pkce-test-1234567890';
    const code = idp.issueCode({
      nonce: 'n1',
      codeChallenge: s256(verifier),
      claims: { sub: 'user-1' },
    });

    const badAuth = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: 'wrong', client_secret: 'wrong' }),
    });
    expect(badAuth.status).toBe(401);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const missingParams = await idp.fetch(`${idp.issuer}/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
        }),
      });
      expect(missingParams.status).toBe(500);
    } finally {
      errorSpy.mockRestore();
    }

    const badVerifier = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code,
        code_verifier: 'wrong-verifier',
      }),
    });
    expect(badVerifier.status).toBe(400);

    const code2 = idp.issueCode({
      nonce: 'n2',
      codeChallenge: s256(verifier),
      claims: { sub: 'user-2' },
    });
    const ok = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code: code2,
        code_verifier: verifier,
      }),
    });
    expect(ok.status).toBe(200);
    const okBody = await readJson(ok);
    expect(okBody['refresh_expires_in']).toBe(1800);

    const code3 = idp.issueCode({
      nonce: 'n3',
      codeChallenge: s256(verifier),
      claims: { sub: 'user-3' },
    });
    idp.refreshExpiresIn = undefined;
    try {
      const noRefreshExp = await idp.fetch(`${idp.issuer}/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          code: code3,
          code_verifier: verifier,
        }),
      });
      expect(noRefreshExp.status).toBe(200);
      const body = await readJson(noRefreshExp);
      expect('refresh_expires_in' in body).toBe(false);
    } finally {
      idp.refreshExpiresIn = 1800;
    }
  });

  it('handles refresh_token grant rotation, optional id_token, and invalid grants', async () => {
    const token1 = idp.issueRefreshToken({ idTokenClaims: { sub: 'user-r1' } });

    const unauth = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, client_secret: 'wrong' }),
    });
    expect(unauth.status).toBe(401);

    const missing = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    });
    expect(missing.status).toBe(400);

    const withIdToken = await idp.fetch(`${idp.issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        refresh_token: token1,
      }),
    });
    expect(withIdToken.status).toBe(200);
    const withIdBody = await readJson(withIdToken);
    expect(typeof withIdBody['id_token']).toBe('string');

    const token2 = idp.issueRefreshToken();
    idp.refreshExpiresIn = undefined;
    try {
      const withoutIdToken = await idp.fetch(`${idp.issuer}/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          refresh_token: token2,
        }),
      });
      expect(withoutIdToken.status).toBe(200);
      const withoutIdBody = await readJson(withoutIdToken);
      expect('id_token' in withoutIdBody).toBe(false);
      expect('refresh_expires_in' in withoutIdBody).toBe(false);
    } finally {
      idp.refreshExpiresIn = 1800;
    }
  });

  it('handles back-channel logout', async () => {
    const token = idp.issueRefreshToken();

    const unauth = await idp.fetch(`${idp.issuer}/logout`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: 'bad', client_secret: CLIENT_SECRET, refresh_token: token }),
    });
    expect(unauth.status).toBe(401);

    const missing = await idp.fetch(`${idp.issuer}/logout`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
    });
    expect(missing.status).toBe(400);

    const ok = await idp.fetch(`${idp.issuer}/logout`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: token }),
    });
    expect(ok.status).toBe(204);
  });

  it('signs JWTs with default and custom options', async () => {
    const defaultJwt = await idp.sign({ sub: 'u1' });
    const customJwt = await idp.sign(
      { sub: 'u2' },
      { alg: 'RS256', kid: 'k2', expiresIn: 60, issuer: 'https://custom.issuer', audience: ['a', 'b'] },
    );
    expect(defaultJwt.split('.')).toHaveLength(3);
    expect(customJwt.split('.')).toHaveLength(3);
  });

  it('returns 500 when /token or /logout handler throws unexpectedly and rejects double close', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const concatSpy = vi
      .spyOn(Buffer, 'concat')
      .mockImplementationOnce(() => {
        throw new Error('token read failure');
      })
      .mockImplementationOnce(() => {
        throw new Error('logout read failure');
      });
    try {
      const tokenErr = await idp.fetch(`${idp.issuer}/token`, { method: 'POST', body: 'a=1' });
      expect(tokenErr.status).toBe(500);
      const logoutErr = await idp.fetch(`${idp.issuer}/logout`, { method: 'POST', body: 'a=1' });
      expect(logoutErr.status).toBe(500);
      expect(errorSpy).toHaveBeenCalledTimes(2);
    } finally {
      concatSpy.mockRestore();
      errorSpy.mockRestore();
    }

    const tempIdp = await startFakeIdp();
    await tempIdp.close();
    await expect(tempIdp.close()).rejects.toThrow(/not running/i);
  });

  it('handles non-Buffer form chunks, missing req.url, and non-TCP server addresses', async () => {
    let captured: http.RequestListener | undefined;
    httpOverride.captureListener = (listener) => {
      captured = listener;
    };
    const temp = await startFakeIdp();
    try {
      const req = new http.IncomingMessage(new Socket());
      req.url = undefined;
      req.method = 'GET';
      const res = new http.ServerResponse(req);
      const writeHead = vi.spyOn(res, 'writeHead');
      captured?.(req, res);
      expect(writeHead).toHaveBeenCalledWith(404, { 'content-type': 'application/json' });
      res.destroy();
      req.destroy();

      const postReq = new http.IncomingMessage(new Socket());
      postReq.url = '/logout';
      postReq.method = 'POST';
      postReq.setEncoding('utf8');
      postReq.push(`client_id=${CLIENT_ID}&client_secret=${CLIENT_SECRET}`);
      postReq.push(null);
      const postRes = new http.ServerResponse(postReq);
      const postWriteHead = vi.spyOn(postRes, 'writeHead');
      captured?.(postReq, postRes);
      await vi.waitFor(() => {
        expect(postWriteHead).toHaveBeenCalledWith(400, { 'content-type': 'application/json' });
      });
      postRes.destroy();
      postReq.destroy();
    } finally {
      await temp.close();
    }

    httpOverride.captureListener = undefined;
    httpOverride.address = () => null;
    await expect(startFakeIdp()).rejects.toThrow('fake idp did not bind a TCP port');

    httpOverride.address = () => '\\\\.\\pipe\\test';
    await expect(startFakeIdp()).rejects.toThrow('fake idp did not bind a TCP port');
  });
});
