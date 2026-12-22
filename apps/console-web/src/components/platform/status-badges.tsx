import type { Workspace } from '../../api/workspaces';
import { pendingLabel, STATUS_LABELS } from './labels';

import styles from './platform.module.css';

/** The workspace's status, and "Archive pending" or "Restore pending" beside it until OpenFGA has it (R4, KTD3). */
export function StatusBadges({ workspace }: Readonly<{ workspace: Pick<Workspace, 'status' | 'sync'> }>) {
  const pending = pendingLabel(workspace);
  const statusClass = workspace.status === 'active' ? styles.badgeActive : '';
  return (
    <span className={styles.statusCell}>
      <span className={`${styles.badge} ${statusClass}`}>{STATUS_LABELS[workspace.status]}</span>
      {pending && <span className={`${styles.badge} ${styles.badgePending}`}>{pending}</span>}
    </span>
  );
}
