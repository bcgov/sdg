import { FontAwesomeIcon, type IconDefinition } from '@repo/design-system/icons';

import styles from './service-guide.module.css';

/** A decorative icon on a light blue square. */
export function IconTile({ icon, size = 'small' }: Readonly<{ icon: IconDefinition; size?: 'small' | 'large' }>) {
  return (
    <span className={styles['iconTile']} data-size={size}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}
