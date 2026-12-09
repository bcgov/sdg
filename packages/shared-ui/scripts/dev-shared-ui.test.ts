// @vitest-environment node
// The dev server's stand-ins for the chart and the edge: a manifest signed with the committed dev key, and the
// loader, manifest and loader.json routes the dev loader and portal-web read.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { preview, type PreviewServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SHARED_UI_PATHS } from '../src/contract.ts';
import type { ManifestEnvelope } from '../src/signing/envelope.ts';
import { verifyManifest } from '../src/signing/verify.ts';
import { devSharedUiRoutes, signDevManifest } from './dev-shared-ui.ts';
import {
  DAY_MS,
  DEFAULT_TTL_DAYS,
  DEV_KEYSET,
  LOADERS_DIR,
  LOADERS_LOCK,
  readKeyset,
  type LoadersLock,
} from './keysets.ts';
import type { ReleaseRecord } from './vite-builds.ts';

const SEQUENCE = 1_795_000_000_000;
const RELEASE: ReleaseRecord = {
  schema: 1,
  sequence: SEQUENCE,
  bundle: { path: `/shared-ui/${SHARED_UI_PATHS.bundles}shared-ui-BeJDFGwY.js`, integrity: `sha384-${'A'.repeat(64)}` },
};

const workDir = mkdtempSync(join(tmpdir(), 'shared-ui-dev-'));
const releaseFile = join(workDir, 'release.json');
writeFileSync(releaseFile, JSON.stringify(RELEASE));

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe('signDevManifest', () => {
  it('signs the build in release.json with the committed dev key, which the dev keyset verifies', async () => {
    const before = Date.now();
    const envelope = signDevManifest(releaseFile);

    const result = await verifyManifest(envelope, {
      keys: readKeyset(DEV_KEYSET).keys,
      keyset: DEV_KEYSET,
      now: Date.now(),
      floor: 0,
    });
    expect(result.ok && result.payload).toMatchObject({
      keyset: DEV_KEYSET,
      version: `dev-${SEQUENCE}`,
      sequence: SEQUENCE,
      floor: 0,
      bundle: RELEASE.bundle,
    });
    expect(result.ok && result.payload.expires).toBeGreaterThanOrEqual(before + DEFAULT_TTL_DAYS * DAY_MS);
  });
});

interface Answer {
  status: number;
  contentType: string | null;
  cacheControl: string | null;
  body: string;
}

// One real Vite preview server with the routes; `current` is what the build last signed.
let current: ManifestEnvelope | undefined;
let server: PreviewServer;

beforeAll(async () => {
  mkdirSync(join(workDir, 'dist'));
  server = await preview({
    configFile: false,
    root: workDir,
    logLevel: 'silent',
    plugins: [devSharedUiRoutes(() => current)],
    preview: { host: '127.0.0.1', port: 0, strictPort: false },
  });
});

afterAll(async () => {
  await server.close();
});

async function request(manifest: ManifestEnvelope | undefined, path: string): Promise<Answer> {
  current = manifest;
  const origin = server.resolvedUrls?.local[0];
  if (!origin) throw new Error('the preview server has no local URL');
  const response = await fetch(new URL(path, origin));
  return {
    status: response.status,
    contentType: response.headers.get('content-type'),
    cacheControl: response.headers.get('cache-control'),
    body: await response.text(),
  };
}

describe('devSharedUiRoutes', () => {
  it('serves the committed dev loader, uncached', async () => {
    await expect(request(undefined, `/${SHARED_UI_PATHS.loader}`)).resolves.toEqual({
      status: 200,
      contentType: 'text/javascript',
      cacheControl: 'no-cache',
      body: readFileSync(`${LOADERS_DIR}${DEV_KEYSET}/loader.js`, 'utf8'),
    });
  });

  it('answers loader.json with the loader URL and the locked dev integrity', async () => {
    const lock: LoadersLock = JSON.parse(readFileSync(LOADERS_LOCK, 'utf8'));
    const answer = await request(undefined, `/${SHARED_UI_PATHS.loaderConfig}?v=1`);
    expect(answer.status).toBe(200);
    expect(answer.contentType).toBe('application/json');
    expect(JSON.parse(answer.body)).toEqual({
      src: `/shared-ui/${SHARED_UI_PATHS.loader}`,
      integrity: lock[DEV_KEYSET]!.integrity,
    });
  });

  it('serves the current manifest, or a 503 until the first build has signed one', async () => {
    const manifest = signDevManifest(releaseFile);
    const served = await request(manifest, `/${SHARED_UI_PATHS.manifest}`);
    expect(served.status).toBe(200);
    expect(served.cacheControl).toBe('no-cache');
    expect(JSON.parse(served.body)).toEqual(manifest);

    const pending = await request(undefined, `/${SHARED_UI_PATHS.manifest}`);
    expect(pending.status).toBe(503);
    expect(pending.body).toBe('the first build has not finished');
  });

  it('passes every other path, the old header paths included, on to the preview server', async () => {
    current = signDevManifest(releaseFile);
    const paths = [`/${SHARED_UI_PATHS.bundles}shared-ui-a.js`, '/header/v1/loader.js', '/header/v1/manifest.json'];
    const answers = await Promise.all(paths.map((path) => request(current, path)));
    for (const answer of answers) expect(answer.status).toBe(404);
  });
});
