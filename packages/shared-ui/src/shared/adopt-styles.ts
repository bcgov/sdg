/**
 * Returns a function that gives a shadow root one constructed sheet built from `cssParts`, in order, shared by every
 * root it is called with. Constructed sheets are not governed by style-src, so no CSP needs a style allowance.
 */
export function createStyleAdopter(cssParts: readonly string[]): (root: ShadowRoot) => void {
  let sheet: CSSStyleSheet | undefined;
  return (root) => {
    // jsdom has no adoptedStyleSheets; tests assert DOM state only and e2e proves the styles.
    if (!('adoptedStyleSheets' in root)) return;
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(cssParts.join('\n'));
    }
    root.adoptedStyleSheets = [sheet];
  };
}
