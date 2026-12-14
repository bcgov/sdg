// The package's JSX defaults to Preact (the element); the React files in this folder carry a
// `@jsxImportSource react` pragma, which both TypeScript and Vite honour per file.
export type { FooterAttributeName, FooterSlotName } from '../contract.js';
export { FOOTER_ATTRIBUTES, FOOTER_SLOTS, FOOTER_TAG } from '../contract.js';
export type { SdgFooterAttributes } from '../types.js';
export type { SdgFooterIntrinsicProps } from './jsx.js';
export { DEFAULT_LOADER_CONFIG_URL, loadSharedUi } from '../../react/load-script.js';
export { SdgFooter, type SdgFooterProps } from './sdg-footer.js';
