import * as http from 'node:http';
import { Socket } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { json, startHttpStub, unreachable, type HttpStub } from './http-stub.js';

const httpHook = vi.hoisted(
  (): {
    address?: () => ReturnType<http.Server['address']>;
    captureListener?: (listener: http.RequestListener) => void;
  } => ({}),
);

function wrapCreateServer(actual: typeof import('node:http')): typeof actual.createServer {
  return (optionsOrListener?: http.ServerOptions | http.RequestListener, requestListener?: http.RequestListener) => {
    const listener = typeof optionsOrListener === 'function' ? optionsOrListener : requestListener;
    if (listener) httpHook.captureListener?.(listener);
    const server =
      typeof optionsOrListener === 'function'
        ? actual.createServer(optionsOrListener)
        : actual.createServer(optionsOrListener ?? {}, requestListener);
    if (httpHook.address) {
      server.address = httpHook.address;
    }
    return server;
  };
}

vi.mock(import('node:http'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, createServer: wrapCreateServer(actual) };
});

describe('startHttpStub', () => {
  let stub: HttpStub;

  beforeAll(async () => {
    stub = await startHttpStub(json(200, { ok: true }));
  });

  afterAll(async () => {
    await stub.close();
  });

  beforeEach(() => {
    stub.reset();
    httpHook.address = undefined;
    httpHook.captureListener = undefined;
  });

  it('records requests, answers with default/custom responders, and resets', async () => {
    const first = await fetch(`${stub.url}/items`, { method: 'POST', body: 'payload' });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(stub.received).toEqual([expect.objectContaining({ method: 'POST', url: '/items', body: 'payload' })]);

    stub.respond = json(201, { id: 1 }, { 'x-custom': 'yes' });
    const second = await fetch(`${stub.url}/created`);
    expect(second.status).toBe(201);
    expect(second.headers.get('x-custom')).toBe('yes');
    expect(await second.json()).toEqual({ id: 1 });

    stub.reset();
    expect(stub.received).toEqual([]);
    const third = await fetch(`${stub.url}/after-reset`);
    expect(third.status).toBe(200);
    expect(await third.json()).toEqual({ ok: true });
  });

  it('drops the connection with the unreachable responder and rejects on double close', async () => {
    stub.respond = unreachable;
    await expect(fetch(`${stub.url}/down`)).rejects.toThrow(/fetch failed/i);

    const temp = await startHttpStub(json(204, null));
    await temp.close();
    await expect(temp.close()).rejects.toThrow(/not running/i);
  });

  it('handles missing method/url on IncomingMessage and non-TCP server addresses', async () => {
    let captured: http.RequestListener | undefined;
    httpHook.captureListener = (listener) => {
      captured = listener;
    };
    const temp = await startHttpStub(json(200, { fallback: true }));
    try {
      const req = new http.IncomingMessage(new Socket());
      req.method = undefined;
      req.url = undefined;
      const res = new http.ServerResponse(req);
      const endSpy = vi.spyOn(res, 'end');
      captured?.(req, res);
      req.push('abc');
      req.push(null);
      await vi.waitFor(() => expect(endSpy).toHaveBeenCalledTimes(1));
      expect(temp.received).toEqual([expect.objectContaining({ method: '', url: '', body: 'abc' })]);
      res.destroy();
      req.destroy();
    } finally {
      await temp.close();
    }

    httpHook.captureListener = undefined;
    httpHook.address = () => null;
    await expect(startHttpStub(json(200, {}))).rejects.toThrow('HTTP stub did not bind a TCP port');

    httpHook.address = () => '\\\\.\\pipe\\test';
    await expect(startHttpStub(json(200, {}))).rejects.toThrow('HTTP stub did not bind a TCP port');
  });
});
