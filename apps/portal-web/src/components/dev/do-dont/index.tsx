import { Heading } from '@repo/design-system/components/heading';
import type { JSX, ReactNode } from 'react';

import styles from './do-dont.module.css';

export interface DoDontProps {
  /** What to do, as `<li>` elements. */
  recommended: ReactNode;
  /** What not to do, as `<li>` elements. */
  avoid: ReactNode;
}

/** "Recommended" and "Avoid" lists side by side, as on the designers' Figma pages; stacked when narrow. */
export function DoDont({ recommended, avoid }: Readonly<DoDontProps>): JSX.Element {
  return (
    <div className={styles['doDont']}>
      <div>
        <Heading level={3}>Recommended</Heading>
        <ul>{recommended}</ul>
      </div>
      <div>
        <Heading level={3}>Avoid</Heading>
        <ul>{avoid}</ul>
      </div>
    </div>
  );
}
