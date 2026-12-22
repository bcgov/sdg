import type { DataTableSearchChange } from '@repo/design-system/components/data-table';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Tab, TabList, TabPanel, Tabs, type TabsProps } from '@repo/design-system/components/tabs';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback } from 'react';

import { apiErrorKind } from '../../api/http';
import { type Workspace, workspaceQueryOptions } from '../../api/workspaces';
import { stringParams } from '../feature-flags/table-search';
import { Link } from '../link';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { ActivityTab } from './activity-tab';
import { DETAIL_TABS, type DetailTab, detailTab, withTab } from './detail-search';
import { EditDetailsDialog } from './edit-details-dialog';
import { MembersTab } from './members-tab';
import { PENDING_REFETCH_MS } from './queries';
import { StatusDialog } from './status-dialog';
import { useWorkspaceActions } from './use-workspace-actions';
import { WorkspaceHeader } from './workspace-header';
import { WorkspaceOverview } from './workspace-overview';

import styles from './platform.module.css';

type Key = Parameters<NonNullable<TabsProps['onSelectionChange']>>[0];
const TAB_KEYS: ReadonlySet<Key> = new Set(DETAIL_TABS);
const isDetailTab = (key: Key): key is DetailTab => TAB_KEYS.has(key);

/** The URL's tab and table params, and ways to change them that keep the scroll. */
function useDetailSearch() {
  const search = useSearch({ from: '/_app/workspaces/$workspaceId' });
  const navigate = useNavigate({ from: '/workspaces/$workspaceId' });
  const showTab = useCallback(
    (key: Key) => {
      if (isDetailTab(key)) void navigate({ search: withTab(search, key), resetScroll: false });
    },
    [navigate, search],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  return { search, tab: detailTab(search), showTab, onSearchChange };
}

/** The header, the confirmation or failure of the latest action, and the Overview, Members and Activity tabs. */
function WorkspaceDetail({ workspace }: Readonly<{ workspace: Workspace }>) {
  const actions = useWorkspaceActions(workspace);
  const { search, tab, showTab, onSearchChange } = useDetailSearch();
  return (
    <>
      <div className={styles.notices}>
        <output className={styles.status} aria-label="Workspace updates">
          {actions.status && <InlineAlert variant="success" description={actions.status} />}
        </output>
        {actions.notice && <NoticeAlert notice={actions.notice} onDismiss={actions.dismiss} />}
      </div>
      <WorkspaceHeader workspace={workspace} actions={actions} />
      <Tabs selectedKey={tab} onSelectionChange={showTab}>
        <TabList aria-label={`${workspace.name} sections`}>
          <Tab id="overview">Overview</Tab>
          <Tab id="members">Members</Tab>
          <Tab id="activity">Activity</Tab>
        </TabList>
        <TabPanel id="overview">
          <WorkspaceOverview workspace={workspace} />
        </TabPanel>
        <TabPanel id="members">
          <MembersTab workspaceId={workspace.id} search={search} onSearchChange={onSearchChange} />
        </TabPanel>
        <TabPanel id="activity">
          <ActivityTab workspaceId={workspace.id} search={search} onSearchChange={onSearchChange} />
        </TabPanel>
      </Tabs>
      {actions.isEditing && (
        <EditDetailsDialog workspace={workspace} isOpen onSaved={actions.onEdited} onClose={actions.closeEdit} />
      )}
      <StatusDialog
        name={workspace.name}
        change={actions.confirming}
        isPending={actions.isChanging}
        onConfirm={actions.confirm}
        onCancel={actions.cancel}
      />
    </>
  );
}

/**
 * Platform › Workspaces › one workspace (R15, R26, R28, KTD21): read only apart from Edit details, Archive and
 * Restore; members are managed inside the workspace. While its status isn't in OpenFGA yet, it refetches so the
 * pending badge clears.
 */
export function WorkspaceDetailPage({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const read = useQuery({
    ...workspaceQueryOptions(workspaceId),
    refetchInterval: (query) => (query.state.data?.sync === 'pending' ? PENDING_REFETCH_MS : false),
  });
  const { data, error, refetch } = read;
  const retry = useCallback(() => void refetch(), [refetch]);
  let body;
  if (data) body = <WorkspaceDetail workspace={data} />;
  else if (apiErrorKind(error) === 'not-found') body = <Text elementType="p">There is no such workspace.</Text>;
  else if (error) {
    const notice = loadFailureNotice(error, 'This workspace', retry);
    body = notice && <NoticeAlert notice={notice} />;
  } else body = <Text elementType="p">Loading the workspace…</Text>;
  return (
    <div className={styles.page}>
      <Link to="/workspaces">All workspaces</Link>
      {body}
    </div>
  );
}
