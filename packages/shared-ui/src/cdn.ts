// Entry of the self-contained CDN bundle (`vite build --mode cdn`): one classic script per major that defines every
// shared-ui element. Each element registers with an explicit call: a bare side-effect import would be dropped, since
// package.json marks src side-effect free.
import { defineSdgFooter } from './footer/element/sdg-footer-element.js';
import { defineSdgHeader } from './header/element/sdg-header-element.js';

// Both in one synchronous run, so either element being defined means the whole bundle is on the page: the loader
// checks only <sdg-header>, and its committed bytes must not change within a major.
defineSdgHeader();
defineSdgFooter();
