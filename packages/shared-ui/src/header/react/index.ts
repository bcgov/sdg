// The package's JSX defaults to Preact (the element); the React files in this folder carry a
// `@jsxImportSource react` pragma, which both TypeScript and Vite honour per file.
export type { HeaderAttributeName, HeaderEventName } from '../contract.js';
export { HEADER_ATTRIBUTES, HEADER_EVENTS, HEADER_TAG, RETURN_TO_PARAM, withReturnTo } from '../contract.js';
export type { SdgHeaderAttributes, SdgHomeEvent, SdgLoginEvent, SdgLogoutEvent, SdgSettingsEvent } from '../types.js';
export type { SdgHeaderIntrinsicProps } from './jsx.js';
// The loader injection is shared with <SdgFooter> (src/react/load-script.ts); `loadSdgHeader` loads the whole bundle.
export { DEFAULT_LOADER_CONFIG_URL, loadSharedUi, loadSharedUi as loadSdgHeader } from '../../react/load-script.js';
export { SdgHeader, type SdgHeaderProps } from './sdg-header.js';
