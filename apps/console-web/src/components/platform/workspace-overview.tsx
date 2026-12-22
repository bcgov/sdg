import type { Workspace } from '../../api/workspaces';
import { dateTime } from '../feature-flags/labels';
import { adminNames, personName, STATUS_LABELS } from './labels';

import styles from './platform.module.css';

/** The workspace's facts (R13, R26): description, status, admins, member count, and who created it and when. */
export function WorkspaceOverview({ workspace }: Readonly<{ workspace: Workspace }>) {
  return (
    <div className={styles.tabPanel}>
      <dl className={styles.facts}>
        <dt>Description</dt>
        <dd>{workspace.description ?? 'No description.'}</dd>
        <dt>Status</dt>
        <dd>{STATUS_LABELS[workspace.status]}</dd>
        <dt>Admins</dt>
        <dd>{adminNames(workspace)}</dd>
        <dt>Members</dt>
        <dd>{workspace.memberCount}</dd>
        <dt>Created</dt>
        <dd>
          <time dateTime={workspace.createdAt}>{dateTime.format(new Date(workspace.createdAt))}</time> by{' '}
          {personName(workspace.createdBy)}
        </dd>
      </dl>
    </div>
  );
}
