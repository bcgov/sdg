// shared-ui's served contract: the one major and the paths every embedding site and every element shares. No Preact
// import, so the React wrappers can use it without pulling Preact in.

/**
 * The major version of all of shared-ui, in every path under `v<SHARED_UI_MAJOR>/`. One loader, manifest and bundle
 * serve every element, so a breaking change to any element (a renamed attribute, slot or event, a changed reserved
 * height or pre-load target) is a new major for all of them. Within a major the loader's URL and bytes never change;
 * releases reach visitors through the signed manifest, and carry no version in code.
 */
export const SHARED_UI_MAJOR = 1;

/** The served paths of this major, relative to the shared-ui root (the edge serves that root at `/shared-ui/`). */
export const SHARED_UI_PATHS: Readonly<Record<'loader' | 'manifest' | 'loaderConfig' | 'bundles', string>> = {
  /** The SRI-pinned loader for the environment's keyset: the one script sites embed. */
  loader: `v${SHARED_UI_MAJOR}/loader.js`,
  /** The signed release manifest the loader fetches. */
  manifest: `v${SHARED_UI_MAJOR}/manifest.json`,
  /** `{ src, integrity }` of the loader, for in-repo apps. */
  loaderConfig: `v${SHARED_UI_MAJOR}/loader.json`,
  /** Folder of the immutable, content-hashed release bundles. */
  bundles: `v${SHARED_UI_MAJOR}/bundles/`,
};
