// The footer's public contract: what implementers' markup depends on. No Preact import, so the React wrapper can use
// it without pulling Preact in. Renaming or removing anything here, or changing what it means, is a breaking change,
// i.e. a new SHARED_UI_MAJOR (src/contract.ts). The footer has no events.

export const FOOTER_TAG = 'sdg-footer';

export const FOOTER_ATTRIBUTES = {
  /** Boolean: present means the rows' contents span the full width instead of the responsive max-width container. */
  fluid: 'fluid',
} as const;

export const FOOTER_SLOTS = {
  /** The site's own links (`<a slot="links">`), listed under "More Info" in document order. */
  links: 'links',
} as const;

export type FooterAttributeName = (typeof FOOTER_ATTRIBUTES)[keyof typeof FOOTER_ATTRIBUTES];
export type FooterSlotName = (typeof FOOTER_SLOTS)[keyof typeof FOOTER_SLOTS];
