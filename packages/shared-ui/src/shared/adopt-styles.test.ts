import { describe, expect, it } from 'vitest';

import { createStyleAdopter } from './adopt-styles.js';

const shadowRoot = (): ShadowRoot => document.createElement('div').attachShadow({ mode: 'open' });

const selectors = (sheet: CSSStyleSheet | undefined): string[] =>
  [...(sheet?.cssRules ?? [])].map((rule) => (rule instanceof CSSStyleRule ? rule.selectorText : rule.cssText));

describe('createStyleAdopter', () => {
  it('gives every root the same sheet, built from the parts in order', () => {
    const adopt = createStyleAdopter(['.layout { color: red; }', '.element { color: blue; }']);
    const first = shadowRoot();
    const second = shadowRoot();
    adopt(first);
    adopt(second);

    expect(first.adoptedStyleSheets).toHaveLength(1);
    expect(second.adoptedStyleSheets[0]).toBe(first.adoptedStyleSheets[0]);
    expect(selectors(first.adoptedStyleSheets[0])).toEqual(['.layout', '.element']);
  });

  it('builds a separate sheet for each adopter', () => {
    const a = shadowRoot();
    const b = shadowRoot();
    createStyleAdopter(['.a { color: red; }'])(a);
    createStyleAdopter(['.b { color: red; }'])(b);

    expect(a.adoptedStyleSheets[0]).not.toBe(b.adoptedStyleSheets[0]);
    expect(selectors(b.adoptedStyleSheets[0])).toEqual(['.b']);
  });
});
