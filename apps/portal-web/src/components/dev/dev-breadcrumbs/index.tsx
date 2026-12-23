import { useLocation } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Link } from '../../link';
import { DEV_PAGES, devPageGroup, type DevPageGroup } from '../dev-pages';

import styles from './dev-breadcrumbs.module.css';

const selectPathname = (location: { pathname: string }) => location.pathname;

/** The group of the dev page at the current path, or `undefined` on the /dev index or an unregistered path. */
export function useCurrentDevPageGroup(): DevPageGroup | undefined {
  const pathname = useLocation({ select: selectPathname });
  const page = DEV_PAGES.find(({ to }) => to === pathname);
  return page ? devPageGroup(page) : undefined;
}

/**
 * Where a dev page sits: the /dev index, then its group's section of the index. The page itself isn't listed: its
 * heading follows.
 */
export function DevBreadcrumbs({ group }: Readonly<{ group: DevPageGroup }>): JSX.Element {
  return (
    <nav aria-label="Breadcrumb" className={styles['breadcrumbs']}>
      <ol className={styles['list']}>
        <li className={styles['item']}>
          <Link to="/dev">Dev pages</Link>
        </li>
        <li className={styles['item']}>
          <Link to="/dev" hash={group.id}>
            {group.title}
          </Link>
        </li>
      </ol>
    </nav>
  );
}
