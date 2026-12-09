import { h, render } from 'preact';

import { FOOTER_ATTRIBUTES, FOOTER_TAG } from '../contract.js';
import { Footer } from './footer.js';

import layoutCss from '../../shared/layout.css?inline';
import css from './styles.css?inline';

let sheet: CSSStyleSheet | undefined;

// One constructed sheet shared by every instance, as the header does: constructed sheets are not governed by
// style-src, so no CSP needs a style allowance (R11).
function adoptStyles(root: ShadowRoot): void {
  // jsdom has no adoptedStyleSheets; tests assert DOM state only and e2e proves the styles.
  if (!('adoptedStyleSheets' in root)) return;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    // The shared width first, so the header's and footer's contents line up (R8).
    sheet.replaceSync([layoutCss, css].join('\n'));
  }
  root.adoptedStyleSheets = [sheet];
}

/** `<sdg-footer>`: renders the Preact footer into an open shadow root. It has no events and handles no clicks. */
export class SdgFooterElement extends HTMLElement {
  static readonly observedAttributes: readonly string[] = Object.values(FOOTER_ATTRIBUTES);

  readonly #root: ShadowRoot;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
    adoptStyles(this.#root);
  }

  connectedCallback(): void {
    this.#render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render();
  }

  disconnectedCallback(): void {
    render(null, this.#root);
  }

  #render(): void {
    render(
      h(Footer, { fluid: this.hasAttribute(FOOTER_ATTRIBUTES.fluid), year: new Date().getUTCFullYear() }),
      this.#root,
    );
  }
}

/** Registers `<sdg-footer>`. Safe to call more than once, e.g. when a page loads the script twice. */
export function defineSdgFooter(): void {
  if (!customElements.get(FOOTER_TAG)) customElements.define(FOOTER_TAG, SdgFooterElement);
}
