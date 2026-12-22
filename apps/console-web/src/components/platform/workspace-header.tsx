import { Button } from '@repo/design-system/components/button';
import { Heading } from '@repo/design-system/components/heading';
import { useId, useMemo } from 'react';

import type { Workspace } from '../../api/workspaces';
import { Link } from '../link';
import { StatusBadges } from './status-badges';
import type { WorkspaceActions } from './use-workspace-actions';

import styles from './platform.module.css';

interface WorkspaceHeaderProps {
  workspace: Workspace;
  actions: WorkspaceActions;
}

/**
 * The workspace's name, status and description, with its actions: Open workspace always (an archived
 * one opens read-only), Edit details and Archive while active, and only Restore while archived.
 */
export function WorkspaceHeader({ workspace, actions }: Readonly<WorkspaceHeaderProps>) {
  const headingId = useId();
  const archived = workspace.status === 'archived';
  const params = useMemo(() => ({ workspaceId: workspace.id }), [workspace.id]);
  return (
    <section className={styles.header} aria-labelledby={headingId}>
      <div className={styles.title}>
        <div className={styles.titleRow}>
          <Heading level={2} id={headingId}>
            {workspace.name}
          </Heading>
          <StatusBadges workspace={workspace} change={actions.lastChange} />
        </div>
        {workspace.description && <p className={styles.description}>{workspace.description}</p>}
      </div>
      <div className={styles.actions}>
        <Link to="/w/$workspaceId/overview" params={params} isButton buttonVariant="secondary" size="small">
          Open workspace
        </Link>
        {archived ? (
          <Button size="small" variant="secondary" isPending={actions.isChanging} onPress={actions.askRestore}>
            Restore
          </Button>
        ) : (
          <>
            <Button size="small" variant="secondary" onPress={actions.edit}>
              Edit details
            </Button>
            <Button size="small" variant="secondary" danger isPending={actions.isChanging} onPress={actions.askArchive}>
              Archive
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
