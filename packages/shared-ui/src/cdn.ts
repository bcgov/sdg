// Entry of the self-contained CDN bundle (`vite build --mode cdn`): one classic script per major that defines every
// shared-ui element. Each element registers with an explicit call: a bare side-effect import would be dropped, since
// package.json marks src side-effect free.
import { defineSdgHeader } from './header/element/sdg-header-element.js';

defineSdgHeader();
