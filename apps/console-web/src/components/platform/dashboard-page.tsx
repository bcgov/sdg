import { Card } from '@repo/design-system/components/card';
import { DataTable, dataTableColumnHelper, type TableConfig } from '@repo/design-system/components/data-table';
import { Heading } from '@repo/design-system/components/heading';
import { useCallback, useMemo } from 'react';

import type { Dashboard } from '../../api/platform-workspaces';
import type { RoleEvent } from '../../api/role-history';
import { dateTime } from '../feature-flags/labels';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { HelloWorld } from '../hello-world';
import { Link } from '../link';
import { actionLabel, actorLabel, roleWithWorkspace, subjectLabel } from '../role-history/role-labels';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { CreateWorkspaceAction } from './create-workspace-dialog';
import { useDashboard } from './queries';

import styles from './platform.module.css';

const column = dataTableColumnHelper<RoleEvent>();

const COLUMNS = [
  column.accessor('createdAt', {
    id: 'when',
    header: 'When',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
  column.accessor(subjectLabel, { id: 'person', header: 'Person' }),
  column.accessor(roleWithWorkspace, { id: 'role', header: 'Role' }),
  column.accessor(actionLabel, { id: 'action', header: 'Action' }),
  column.accessor(actorLabel, { id: 'by', header: 'By' }),
];

/** One fixed page: the latest changes, with the full history a link away. */
const LATEST_CONFIG: TableConfig = { mode: 'cursor' };
const NO_PAGING = { mode: 'cursor', older: null, newer: null } as const;
const NO_SEARCH = {};
const ignoreSearch = () => undefined;
const eventId = (event: RoleEvent) => String(event.id);
const NO_EVENTS: readonly RoleEvent[] = [];
const MESSAGES = { empty: 'No role has been granted or revoked yet.' };

function Counts({ dashboard }: Readonly<{ dashboard: Dashboard | undefined }>) {
  const counts = [
    { title: 'Active workspaces', value: dashboard?.workspaces.active },
    { title: 'Archived workspaces', value: dashboard?.workspaces.archived },
    { title: 'Console users', value: dashboard?.consoleUsers },
  ];
  return (
    <div className={styles.counts}>
      {counts.map(({ title, value }) => (
        <Card key={title} title={title} titleElement="h2">
          <p className={styles.count}>{value ?? '…'}</p>
        </Card>
      ))}
    </div>
  );
}

/**
 * Platform › Dashboard (R29, R33): how many workspaces are active and archived, how many people use the console, the
 * latest role changes, and Create workspace. A platform admin with no workspace lands here.
 */
export function DashboardPage() {
  const dashboard = useDashboard();
  const { data, error, refetch } = dashboard;
  const retry = useCallback(() => void refetch(), [refetch]);
  const notice = useMemo(() => (error ? loadFailureNotice(error, 'The dashboard', retry) : null), [error, retry]);
  return (
    <div className={styles.page}>
      <CreateWorkspaceAction />
      {notice && <NoticeAlert notice={notice} />}
      <Counts dashboard={data} />
      <section className={styles.page} aria-labelledby="latest-role-changes">
        <div className={styles.sectionHeader}>
          <Heading level={2} id="latest-role-changes">
            Latest role changes
          </Heading>
          <Link to="/settings/role-history">All role history</Link>
        </div>
        <DataTable
          caption="Latest role changes"
          hideCaption
          columns={COLUMNS}
          rows={data?.recentRoleChanges ?? NO_EVENTS}
          getRowId={eventId}
          config={LATEST_CONFIG}
          paging={NO_PAGING}
          search={NO_SEARCH}
          onSearchChange={ignoreSearch}
          status={tableStatus(dashboard)}
          messages={MESSAGES}
        />
      </section>
      <HelloWorld />
    </div>
  );
}
