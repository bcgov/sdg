// shared-ui's served contract: the one major and the paths every embedding site and every element shares. No Preact
// import, so the React wrappers can use it without pulling Preact in.

/**
 * The major version of all of shared-ui, in every path under `v<SHARED_UI_MAJOR>/`. One loader, manifest and bundle
 * serve every element, so a breaking change to any element (a renamed attribute, slot or event, a changed reserved
 * height or pre-load target) is a new major for all of them. Within a major the loader's URL and bytes never change;
 * releases reach visitors through the signed manifest, and carry no version in code.
 */
export const SHARED_UI_MAJOR = 1;

export type SharedUiPaths = Readonly<Record<'loader' | 'manifest' | 'loaderConfig' | 'bundles', string>>;

/**
 * The served paths of a major, relative to the shared-ui root (the edge serves that root at `/shared-ui/`). The loader
 * and the manifest check take the major as a parameter, so they read the layout from here rather than from
 * `SHARED_UI_PATHS`.
 */
export function sharedUiPaths(major: number): SharedUiPaths {
  return {
    /** The SRI-pinned loader for the environment's keyset: the one script sites embed. */
    loader: `v${major}/loader.js`,
    /** The signed release manifest the loader fetches. */
    manifest: `v${major}/manifest.json`,
    /** `{ src, integrity }` of the loader, for in-repo apps. */
    loaderConfig: `v${major}/loader.json`,
    /** Folder of the immutable, content-hashed release bundles. */
    bundles: `v${major}/bundles/`,
  };
}

/** The served paths of this major. */
export const SHARED_UI_PATHS: SharedUiPaths = sharedUiPaths(SHARED_UI_MAJOR);
