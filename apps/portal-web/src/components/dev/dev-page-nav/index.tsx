import { Link } from '@repo/design-system/components/link';
import { useId, type JSX } from 'react';

import { useCurrentSection } from '../../on-this-page/use-current-section';

import styles from './dev-page-nav.module.css';

export interface DevNavItem {
  /** The id of the section heading to jump to. */
  id: string;
  title: string;
}

export interface DevPageNavProps {
  items: readonly DevNavItem[];
}

/**
 * The page's sections as in-page links, marking the one being read. These are fragment links on the current page, so
 * they use the design-system `Link` directly: the router `Link` would mark every one of them as the current page.
 */
export function DevPageNav({ items }: Readonly<DevPageNavProps>): JSX.Element {
  const current = useCurrentSection(items.map((item) => item.id));
  const headingId = useId();

  return (
    <nav aria-labelledby={headingId}>
      <p id={headingId} className={styles['heading']}>
        On this page
      </p>
      <ul className={styles['list']}>
        {items.map(({ id, title }) => (
          <li key={id} className={styles['item']} data-current={id === current || undefined}>
            <Link href={`#${id}`} aria-current={id === current ? 'location' : undefined}>
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
