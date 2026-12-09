// @vitest-environment jsdom
// src/cdn.ts registers each element with an explicit define call; a bare side-effect import would be dropped by the
// build. So this builds the CDN bundle and runs the built bytes, rather than importing the entry module.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';

import { build } from 'vite';
import { afterAll, expect, it } from 'vitest';

import { cdnBuildConfig } from '../scripts/vite-builds.ts';
import { FOOTER_TAG } from './footer/contract.ts';
import { HEADER_TAG } from './header/contract.ts';

const workDir = mkdtempSync(join(tmpdir(), 'shared-ui-cdn-'));

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

it('defines every shared-ui element when the built bundle runs', async () => {
  const outDir = join(workDir, 'cdn');
  await build({
    configFile: false,
    logLevel: 'silent',
    ...cdnBuildConfig({ outDir, releaseFile: join(workDir, 'release.json') }),
  });
  const bundle = readdirSync(outDir, { recursive: true, withFileTypes: true }).find((entry) => entry.isFile());
  expect(customElements.get(HEADER_TAG)).toBeUndefined();
  expect(customElements.get(FOOTER_TAG)).toBeUndefined();

  // Run the built script against this jsdom window's globals, as the loader's <script> would.
  runInThisContext(readFileSync(join(bundle!.parentPath, bundle!.name), 'utf8'));

  expect(customElements.get(HEADER_TAG)).toBeTypeOf('function');
  expect(customElements.get(FOOTER_TAG)).toBeTypeOf('function');
});
