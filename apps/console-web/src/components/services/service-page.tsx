import type { DataTableSearchChange } from '@repo/design-system/components/data-table';
import { Tab, TabList, TabPanel, Tabs, type TabsProps } from '@repo/design-system/components/tabs';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback } from 'react';

import { apiErrorKind } from '../../api/http';
import { type ConsoleService, serviceQueryOptions } from '../../api/services';
import { stringParams } from '../feature-flags/table-search';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { useWorkspaceAccess } from '../workspace/use-workspace-access';
import { guideVersion, type GuideVersion, serviceTab, withTab, withVersion } from './detail-search';
import { GuideTab } from './guide-tab';
import { HistoryTable } from './history-table';
import { ReturnedComment, ServiceAlerts } from './service-alerts';
import { ServiceDialogs } from './service-dialogs';
import { ServiceHeader, type ServicePermissions } from './service-header';
import { useServiceActions } from './use-service-actions';

import styles from '../platform/platform.module.css';

type Key = Parameters<NonNullable<TabsProps['onSelectionChange']>>[0];

/** The address's tab, version and history page, and ways to change them that keep the scroll. */
function useServiceSearch() {
  const search = useSearch({ from: '/_app/w/$workspaceId/services_/$serviceId' });
  const navigate = useNavigate({ from: '/w/$workspaceId/services/$serviceId' });
  const showTab = useCallback(
    (key: Key) =>
      void navigate({ search: withTab(search, key === 'history' ? 'history' : 'guide'), resetScroll: false }),
    [navigate, search],
  );
  const showVersion = useCallback(
    (version: GuideVersion) => void navigate({ search: withVersion(search, version), resetScroll: false }),
    [navigate, search],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  return { search, showTab, showVersion, onSearchChange };
}

interface ServiceDetailProps {
  service: ConsoleService;
  permissions: ServicePermissions;
}

/** What the latest action left, the header and its actions, the reviewer's comment, and the Guide and History tabs. */
function ServiceDetail({ service, permissions }: Readonly<ServiceDetailProps>) {
  const actions = useServiceActions(service);
  const { search, showTab, showVersion, onSearchChange } = useServiceSearch();
  return (
    <>
      <div className={styles.notices}>
        <ServiceAlerts service={service} actions={actions} />
      </div>
      <ServiceHeader service={service} permissions={permissions} actions={actions} />
      <ReturnedComment service={service} />
      <Tabs selectedKey={serviceTab(search)} onSelectionChange={showTab}>
        <TabList aria-label={`${actions.name} sections`}>
          <Tab id="guide">Guide</Tab>
          <Tab id="history">History</Tab>
        </TabList>
        <TabPanel id="guide">
          <GuideTab service={service} shown={guideVersion(search)} onShow={showVersion} />
        </TabPanel>
        <TabPanel id="history">
          <div className={styles.tabPanel}>
            <HistoryTable service={service} search={search} onSearchChange={onSearchChange} />
          </div>
        </TabPanel>
      </Tabs>
      <ServiceDialogs service={service} actions={actions} />
    </>
  );
}

interface ServicePageProps {
  workspaceId: string;
  serviceId: string;
}

/** Workspace › Services › one service. A viewer, or anyone in an archived workspace, only reads it. */
export function ServicePage({ workspaceId, serviceId }: Readonly<ServicePageProps>) {
  const access = useWorkspaceAccess(workspaceId);
  const { data, error, refetch } = useQuery(serviceQueryOptions(workspaceId, serviceId));
  const retry = useCallback(() => void refetch(), [refetch]);
  let body;
  // Before the data: a service deleted or moved while this page was open is still in the cache.
  if (apiErrorKind(error) === 'not-found') {
    body = <Text elementType="p">There is no such service in this workspace. It may have been deleted or moved.</Text>;
  } else if (data && access) body = <ServiceDetail service={data} permissions={access} />;
  else if (error) {
    const notice = loadFailureNotice(error, 'This service', retry);
    body = notice && <NoticeAlert notice={notice} />;
  } else body = <Text elementType="p">Loading the service…</Text>;
  return <div className={styles.page}>{body}</div>;
}
