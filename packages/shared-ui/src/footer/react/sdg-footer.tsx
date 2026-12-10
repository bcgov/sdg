/** @jsxImportSource react */
import { useEffect, type ReactNode } from 'react';

import { DEFAULT_LOADER_CONFIG_URL, loadSharedUi } from '../../react/load-script.js';
import { FOOTER_TAG } from '../contract.js';
import type { SdgFooterIntrinsicProps } from './jsx.js';

export interface SdgFooterProps {
  /** Full-width contents instead of the responsive max-width container. Set it the same way as on `<SdgHeader>`. */
  fluid?: boolean;
  /**
   * The `{ src, integrity }` of the SRI-pinned shared-ui loader. Defaults to the edge's same-origin
   * `/shared-ui/v1/loader.json`.
   */
  configUrl?: string;
  className?: string;
  /**
   * The site's links, each an `<a slot="links">` with whatever `href`, `target`, `rel` and `aria-label` it needs; the
   * footer lists them under "More Info" and never handles their clicks.
   */
  children?: ReactNode;
}

async function loadFooter(configUrl: string): Promise<void> {
  try {
    await loadSharedUi(configUrl);
  } catch {
    // The loader logs a failure with context; there is nothing else to do, since the page shows no footer.
    return;
  }
  // The loader resolves once the bundle defines <sdg-header>. A bundle from before the footer existed (e.g. while a
  // deploy still serves the previous manifest) defines no <sdg-footer>, and the page then shows no footer.
  if (!customElements.get(FOOTER_TAG)) {
    console.error('shared-ui: the served bundle does not define sdg-footer; the page shows no footer', { configUrl });
  }
}

/**
 * Renders `<sdg-footer>` and loads it through the SRI-pinned loader when the page has not. Shares one loader fetch
 * and `<script>` with `<SdgHeader>`. Holds no footer behavior.
 */
export function SdgFooter({
  fluid = false,
  configUrl = DEFAULT_LOADER_CONFIG_URL,
  className,
  children,
}: Readonly<SdgFooterProps>): ReactNode {
  useEffect(() => {
    void loadFooter(configUrl);
  }, [configUrl]);

  // Typed through jsx.ts, which also declares <sdg-footer> in React's JSX. undefined leaves an attribute off.
  const attributes: SdgFooterIntrinsicProps = { className, fluid: fluid ? '' : undefined };

  return <sdg-footer {...attributes}>{children}</sdg-footer>;
}
