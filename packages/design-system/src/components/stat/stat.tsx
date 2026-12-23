import type { HTMLAttributes, JSX, ReactNode } from 'react';

import styles from './stat.module.css';

export interface StatProps extends Omit<HTMLAttributes<HTMLDListElement>, 'title' | 'children'> {
  /** What the figure counts. A label, not a heading: for a titled item, use `Card`. */
  title: string;
  /** The figure. */
  value: ReactNode;
}

/** A bordered figure under a small label, e.g. a dashboard's count. */
export function Stat({ title, value, className, ...props }: Readonly<StatProps>): JSX.Element {
  return (
    <dl {...props} className={[styles['stat'], className].filter(Boolean).join(' ')}>
      <dt className={styles['title']}>{title}</dt>
      <dd className={styles['value']}>{value}</dd>
    </dl>
  );
}
