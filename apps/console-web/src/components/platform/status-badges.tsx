import type { Workspace } from '../../api/workspaces';
import { pendingLabel, STATUS_LABELS } from './labels';

import styles from './platform.module.css';

interface StatusBadgesProps {
  workspace: Pick<Workspace, 'status' | 'sync'>;
  /** The status change just made on this page, if any: a pending restore then reads "Restore pending". */
  change?: 'archive' | 'restore' | null;
}

/**
 * The workspace's status, and beside it until OpenFGA has it a pending badge: "Archive pending", "Restore pending" or
 * "Changes pending".
 */
export function StatusBadges({ workspace, change }: Readonly<StatusBadgesProps>) {
  const pending = pendingLabel(workspace, change);
  const statusClass = workspace.status === 'active' ? styles.badgeActive : '';
  return (
    <span className={styles.statusCell}>
      <span className={`${styles.badge} ${statusClass}`}>{STATUS_LABELS[workspace.status]}</span>
      {pending && <span className={`${styles.badge} ${styles.badgePending}`}>{pending}</span>}
    </span>
  );
}
