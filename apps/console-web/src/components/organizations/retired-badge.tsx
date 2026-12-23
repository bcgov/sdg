import type { Organization } from '../../api/organizations';

import styles from '../platform/platform.module.css';

/** "Retired" for an organization services can no longer choose; nothing for a current one. */
export function RetiredBadge({ organization }: Readonly<{ organization: Organization }>) {
  return organization.sdg.retiredAt === null ? null : <span className={styles.badge}>Retired</span>;
}
