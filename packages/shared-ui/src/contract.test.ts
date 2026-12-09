import { describe, expect, it } from 'vitest';

import { SHARED_UI_MAJOR, SHARED_UI_PATHS, sharedUiPaths } from './contract.ts';

// Every site embeds these paths: changing one is a breaking change for all of shared-ui (a new major).
describe('shared-ui contract', () => {
  it('pins the loader, manifest, loader-config and bundle paths to one positive integer major', () => {
    expect(Number.isInteger(SHARED_UI_MAJOR)).toBe(true);
    expect(SHARED_UI_MAJOR).toBeGreaterThan(0);
    expect(SHARED_UI_PATHS).toEqual({
      loader: 'v1/loader.js',
      manifest: 'v1/manifest.json',
      loaderConfig: 'v1/loader.json',
      bundles: 'v1/bundles/',
    });
  });

  it('derives every path of another major from the same layout', () => {
    expect(sharedUiPaths(2)).toEqual({
      loader: 'v2/loader.js',
      manifest: 'v2/manifest.json',
      loaderConfig: 'v2/loader.json',
      bundles: 'v2/bundles/',
    });
  });
});
