import type { DetailedHTMLProps, HTMLAttributes } from 'react';

import type { SdgFooterAttributes } from '../types.js';

/** JSX props for `<sdg-footer>` used directly in React (prefer the `SdgFooter` wrapper, which also loads the script). */
export type SdgFooterIntrinsicProps = DetailedHTMLProps<HTMLAttributes<HTMLElement> & SdgFooterAttributes, HTMLElement>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'sdg-footer': SdgFooterIntrinsicProps;
    }
  }
}
