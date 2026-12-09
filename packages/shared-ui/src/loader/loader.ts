// The shared-ui loader (R4, R8–R12, KTD2, KTD4, KTD14): fetches the signed release manifest from the loader's own origin,
// verifies it, enforces expiry and the higher of the remembered and manifest floors, then injects the release's bundle
// with the manifest's hash as its `integrity`. It holds no element code. Any failure loads nothing, logged.
import { sharedUiPaths } from '../contract.ts';
import { HEADER_TAG } from '../header/contract.ts';
import type { ManifestPayload } from '../signing/manifest.ts';
import { verifyManifest, type TrustedKeys } from '../signing/verify.ts';
import { floorKey, readFloor, rememberFloor, type StorageProvider } from './floor-store.ts';

export interface LoaderConfig {
  /** The keyset this loader serves (`pr`, `test`, `prod`, `dev`). */
  keyset: string;
  /** The keyset's primary and backup public keys (R7). */
  keys: TrustedKeys;
  /** The shared-ui major this loader belongs to. */
  major: number;
}

export interface LoaderDeps {
  /** The page's document; its `currentScript` must still be the loader when `loadSharedUi` is called. */
  document: Document;
  fetch: typeof fetch;
  storage: StorageProvider;
  /** Current time, ms since the epoch. */
  now: () => number;
}

/** How a run ended: the bundle was already there, a verified bundle loaded, or nothing loaded (R12). */
export type LoaderOutcome = 'already-defined' | 'loaded' | 'not-loaded';

interface Context {
  config: LoaderConfig;
  deps: LoaderDeps;
  origin: string;
  manifestUrl: string;
}

/** The origin of the loader's own `<script src>`. Read synchronously: `currentScript` is null after the first await. */
function loaderOrigin(document: Document): string | undefined {
  const script = document.currentScript;
  if (!script || !('src' in script) || typeof script.src !== 'string' || script.src === '') return undefined;
  return new URL(script.src).origin;
}

/** The parsed manifest JSON, or `undefined` (logged) when it can't be fetched or parsed. */
async function fetchManifest(context: Context): Promise<{ value: unknown } | undefined> {
  const url = context.manifestUrl;
  try {
    const response = await context.deps.fetch(url, { credentials: 'omit', cache: 'no-cache' });
    if (!response.ok) {
      console.error('shared-ui: manifest request failed; nothing loaded', {
        url,
        status: response.status,
      });
      return undefined;
    }
    return { value: await response.json() };
  } catch (error) {
    console.error('shared-ui: cannot fetch the manifest; nothing loaded', { url, error });
    return undefined;
  }
}

/** Fetches and verifies the manifest without persisting the floor yet. `undefined` (logged) when refused. */
async function fetchRelease(
  context: Context,
): Promise<{ payload: ManifestPayload; stored: number | undefined } | undefined> {
  const { config, deps } = context;
  const key = floorKey(config.keyset, config.major);
  const stored = readFloor(deps.storage, key);
  const manifest = await fetchManifest(context);
  if (!manifest) return undefined;
  const result = await verifyManifest(manifest.value, {
    keys: config.keys,
    keyset: config.keyset,
    now: deps.now(),
    floor: stored ?? 0,
    major: config.major,
  });
  if (!result.ok) {
    console.error('shared-ui: manifest refused; nothing loaded', {
      url: context.manifestUrl,
      reason: result.reason,
    });
    return undefined;
  }
  return { payload: result.payload, stored };
}

/** Injects the release's bundle; resolves `true` on `load` and `false` (logged) on `error`. */
function injectBundle(context: Context, release: ManifestPayload): Promise<boolean> {
  const { document } = context.deps;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = new URL(release.bundle.path, context.origin).href;
    script.integrity = release.bundle.integrity;
    script.crossOrigin = 'anonymous';
    script.addEventListener('load', () => resolve(true), { once: true });
    script.addEventListener(
      'error',
      () => {
        console.warn('shared-ui: bundle failed to load', { src: script.src, version: release.version });
        resolve(false);
      },
      { once: true },
    );
    document.head.append(script);
  });
}

/**
 * Fetches, verifies and injects one release: `true` when its bundle loaded, `false` after a bundle error, and
 * `'refused'` when no release passed the checks. Persists a raised floor only after the bundle loads.
 */
async function attempt(context: Context): Promise<boolean | 'refused'> {
  const release = await fetchRelease(context);
  if (!release) return 'refused';
  const loaded = await injectBundle(context, release.payload);
  if (loaded && (release.stored === undefined || release.payload.floor > release.stored)) {
    rememberFloor(context.deps.storage, floorKey(context.config.keyset, context.config.major), release.payload.floor);
  }
  return loaded;
}

/** One attempt, and after a failed bundle load one more with a refetched manifest (KTD14). */
async function run(context: Context): Promise<LoaderOutcome> {
  const first = await attempt(context);
  if (first === true) return 'loaded';
  if (first === 'refused') return 'not-loaded';
  const retry = await attempt(context);
  if (retry === true) return 'loaded';
  if (retry === 'refused') return 'not-loaded';
  console.error('shared-ui: bundle failed to load after a retry; nothing loaded', {
    url: context.manifestUrl,
  });
  return 'not-loaded';
}

/**
 * Loads the verified shared-ui release unless `<sdg-header>` is already defined (the bundle defines it, so it marks a
 * bundle already on the page). Call it synchronously from the loader
 * script, while `document.currentScript` is the loader. Never rejects: every failure is logged and loads nothing.
 */
export async function loadSharedUi(config: LoaderConfig, deps: LoaderDeps): Promise<LoaderOutcome> {
  const registry = deps.document.defaultView?.customElements ?? globalThis.customElements;
  if (registry?.get(HEADER_TAG)) return 'already-defined';
  const origin = loaderOrigin(deps.document);
  if (!origin) {
    console.error('shared-ui: the loader cannot find its own script src; nothing loaded');
    return 'not-loaded';
  }
  const manifestUrl = new URL(`/shared-ui/${sharedUiPaths(config.major).manifest}`, origin).href;
  try {
    return await run({ config, deps, origin, manifestUrl });
  } catch (error) {
    console.error('shared-ui: the loader failed; nothing loaded', { url: manifestUrl, error });
    return 'not-loaded';
  }
}
