// The header's public contract: what implementers' markup and listeners depend on. No Preact import, so the React
// wrapper can use it without pulling Preact in. Renaming anything here is a breaking change, i.e. a new
// SHARED_UI_MAJOR (src/contract.ts), which also owns the served paths.

export const HEADER_TAG = 'sdg-header';

export const HEADER_ATTRIBUTES = {
  siteTitle: 'site-title',
  userName: 'user-name',
  loginHref: 'login-href',
  /** Boolean: present means the rows' contents span the full width instead of the responsive max-width container. */
  fluid: 'fluid',
} as const;

export const HEADER_EVENTS = {
  login: 'sdg-login',
  logout: 'sdg-logout',
  settings: 'sdg-settings',
  home: 'sdg-home',
} as const;

/**
 * The query parameter SDG adds to its links to other sites: the SDG page (a path, with its search and hash) the
 * visitor left from. The header on the other site reads it and links "Back to SDG" there.
 */
export const RETURN_TO_PARAM = 'return-to';

/** `href` (an absolute URL on another site) with `return-to` set to `returnPath`, a path on SDG. */
export function withReturnTo(href: string, returnPath: string): string {
  const url = new URL(href);
  url.searchParams.set(RETURN_TO_PARAM, returnPath);
  return url.href;
}

export type HeaderAttributeName = (typeof HEADER_ATTRIBUTES)[keyof typeof HEADER_ATTRIBUTES];
export type HeaderEventName = (typeof HEADER_EVENTS)[keyof typeof HEADER_EVENTS];
