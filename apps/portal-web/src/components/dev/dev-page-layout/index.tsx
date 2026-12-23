import { Heading } from '@repo/design-system/components/heading';
import { Link } from '@repo/design-system/components/link';
import type { JSX, ReactNode } from 'react';

import { DevBreadcrumbs, useCurrentDevPageGroup } from '../dev-breadcrumbs';
import type { DevPage } from '../dev-pages';
import { DevPagesMenu } from '../dev-pages-menu';
import { WorkInProgress } from '../work-in-progress';

import styles from './dev-page-layout.module.css';

export interface DevPageLayoutProps {
  title: string;
  description?: string;
  /** The designers' Figma page for the component, linked under the description. */
  figmaUrl?: string;
  /** A page still marked `placeholder` gets a "Work in progress" alert above its sections. */
  status?: DevPage['status'];
  children: ReactNode;
}

/**
 * A dev page: a header with breadcrumbs (on the index, a "Developer reference" label instead), the title and the pages
 * menu, then the sections at full width.
 */
export function DevPageLayout({
  title,
  description,
  figmaUrl,
  status,
  children,
}: Readonly<DevPageLayoutProps>): JSX.Element {
  const group = useCurrentDevPageGroup();
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <div className={styles['intro']}>
          {group ? <DevBreadcrumbs group={group} /> : <p className={styles['eyebrow']}>Developer reference</p>}
          <Heading level={1}>{title}</Heading>
          {description && <p className={styles['description']}>{description}</p>}
          {figmaUrl && (
            <p>
              <Link href={figmaUrl}>Design reference in Figma</Link>
            </p>
          )}
        </div>
        <DevPagesMenu />
      </header>
      <div className={styles['content']}>
        {status === 'placeholder' && (
          <WorkInProgress description="This page isn't finished. Its examples and guidance may be incomplete or change." />
        )}
        {children}
      </div>
    </div>
  );
}
