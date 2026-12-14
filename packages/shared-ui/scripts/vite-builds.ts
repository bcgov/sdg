// The two browser IIFE builds behind vite.config.ts: the release bundle (`--mode cdn`) and a keyset's
// loader (`build:loaders` only). Exported as functions so tests can build into a temporary folder.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { defineLibraryConfig } from '@repo/vite-config';
import type { Plugin, UserConfig } from 'vite';

import { SHARED_UI_PATHS } from '../src/contract.ts';
import { formatJson, PACKAGE_ROOT, type PublicKeys } from './keysets.ts';

/** Overrides `release.json`'s build sequence (ms), e.g. to compare two builds of one commit byte for byte. */
export const SEQUENCE_ENV = 'SHARED_UI_BUILD_SEQUENCE';

/** `release.json`: what the signer needs from a build. Written outside the served tree. */
export interface ReleaseRecord {
  schema: 1;
  /** Build time in ms, or `SHARED_UI_BUILD_SEQUENCE`; every signature of this build carries it. */
  sequence: number;
  bundle: { path: string; integrity: string };
}

// The element is Preact; React files under src/header/react override this with a @jsxImportSource pragma.
export const oxc: UserConfig['oxc'] = { jsx: { runtime: 'automatic', importSource: 'preact' } };

export function sha384Integrity(bytes: Uint8Array | string): string {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

function buildSequence(): number {
  const override = process.env[SEQUENCE_ENV];
  if (override === undefined || override === '') return Date.now();
  const sequence = Number(override);
  if (!Number.isSafeInteger(sequence) || sequence < 0) {
    throw new Error(`${SEQUENCE_ENV} must be a non-negative integer (ms), got "${override}"`);
  }
  return sequence;
}

/** Writes `release.json` for the build's one entry chunk, hashing the bytes as written. */
function releaseJson(releaseFile: string): Plugin {
  return {
    name: 'shared-ui:release-json',
    writeBundle(options, bundle) {
      const entries = Object.values(bundle).filter((output) => output.type === 'chunk' && output.isEntry);
      const [entry] = entries;
      if (entries.length !== 1 || !entry || !options.dir) this.error('the CDN build must emit exactly one entry');
      const bytes = readFileSync(join(options.dir, entry.fileName));
      const record: ReleaseRecord = {
        schema: 1,
        sequence: buildSequence(),
        bundle: { path: `/shared-ui/${entry.fileName}`, integrity: sha384Integrity(bytes) },
      };
      mkdirSync(dirname(releaseFile), { recursive: true });
      writeFileSync(releaseFile, formatJson(record));
    },
  };
}

/** One classic IIFE script from `input`, everything bundled, no chunks, minified, no source map. */
function iifeConfig(input: string, outDir: string, fileName: string, extra: UserConfig): UserConfig {
  return defineLibraryConfig({
    platform: 'browser',
    entry: {},
    overrides: {
      ...extra,
      oxc,
      root: PACKAGE_ROOT,
      logLevel: 'warn',
      build: {
        // Not library mode: lib.formats would merge with the default ['es'] instead of replacing it.
        lib: false,
        outDir: resolve(PACKAGE_ROOT, outDir),
        emptyOutDir: true,
        copyPublicDir: false,
        sourcemap: false,
        minify: true,
        rolldownOptions: {
          input: resolve(PACKAGE_ROOT, input),
          external: () => false,
          output: { format: 'iife', entryFileNames: fileName, codeSplitting: false },
        },
      },
    },
  });
}

/** Where the CDN build writes `release.json`, relative to the package root. */
export const DEFAULT_RELEASE_FILE = 'dist/release.json';

export interface CdnBuildOptions {
  /** Served tree; the image copies it to /srv. */
  outDir?: string;
  /** Outside `outDir`, so it is never served. */
  releaseFile?: string;
}

/**
 * The release bundle: `<outDir>/v1/bundles/shared-ui-<hash>.js`, one entry defining every shared-ui element,
 * content-hashed so it can be cached as immutable, plus `release.json`. Nothing unsigned is served.
 */
export function cdnBuildConfig({
  outDir = 'dist/cdn',
  releaseFile = DEFAULT_RELEASE_FILE,
}: CdnBuildOptions = {}): UserConfig {
  return iifeConfig('src/cdn.ts', outDir, `${SHARED_UI_PATHS.bundles}shared-ui-[hash].js`, {
    plugins: [releaseJson(resolve(PACKAGE_ROOT, releaseFile))],
  });
}

export interface LoaderBuildOptions {
  keyset: string;
  keys: PublicKeys;
  outDir: string;
}

/** A keyset's loader: `src/loader/cdn.ts` with the keyset and its public keys baked in, as `loader.js`. */
export function loaderBuildConfig({ keyset, keys, outDir }: LoaderBuildOptions): UserConfig {
  return iifeConfig('src/loader/cdn.ts', outDir, 'loader.js', {
    define: { SDG_SHARED_UI_KEYSET: JSON.stringify(keyset), SDG_SHARED_UI_KEYS: JSON.stringify(keys) },
  });
}
