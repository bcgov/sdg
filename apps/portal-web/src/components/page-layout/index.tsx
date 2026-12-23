import { Heading } from '@repo/design-system/components/heading';
import { Separator } from '@repo/design-system/components/separator';
import type { ReactNode } from 'react';

import styles from './page-layout.module.css';

interface PageLayoutProps {
  /** The page's h1. */
  title: string;
  /** A line under the title, above the rule. */
  subtitle?: ReactNode;
  /** Above the title, e.g. a breadcrumb. */
  above?: ReactNode;
  /** The page's main action, beside the title. */
  action?: ReactNode;
  children?: ReactNode;
}

/** A page's title, optional subtitle, action and the rule below them, grouped 8px apart, then its content, spaced by the page gap. */
export function PageLayout({ title, subtitle, above, action, children }: Readonly<PageLayoutProps>) {
  const heading = (
    <Heading level={1} className={styles['title']}>
      {title}
    </Heading>
  );
  return (
    <div className={styles['page']}>
      <div className={styles['header']}>
        {above}
        {action ? (
          <div className={styles['titleRow']}>
            {heading}
            {action}
          </div>
        ) : (
          heading
        )}
        {subtitle !== undefined && <p className={styles['subtitle']}>{subtitle}</p>}
        <Separator />
      </div>
      {children}
    </div>
  );
}
