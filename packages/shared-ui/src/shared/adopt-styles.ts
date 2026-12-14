/**
 * Returns a function that gives a shadow root one constructed sheet built from `cssParts`, in order, shared by every
 * root it is called with. Constructed sheets are not governed by style-src, so no CSP needs a style allowance.
 */
export function createStyleAdopter(cssParts: readonly string[]): (root: ShadowRoot) => void {
  let sheet: CSSStyleSheet | undefined;
  return (root) => {
    // A browser without constructable stylesheets gets no styles rather than an error.
    if (!('adoptedStyleSheets' in root)) return;
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(cssParts.join('\n'));
    }
    root.adoptedStyleSheets = [sheet];
  };
}
