import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useLocation, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import { textOf } from '../../api/localized';
import type { ServiceRow } from '../../api/services';
import { dateTime } from '../feature-flags/labels';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { UNKNOWN_PERSON } from '../role-history/role-labels';
import { useWorkspaceAccess } from '../workspace/use-workspace-access';
import { CreateServiceAction } from './create-service';
import { SERVICE_LIST_CONFIG, serviceListQuery } from './list-search';
import { StateBadges } from './state-badges';
import { useServiceList } from './use-services';

import styles from '../workspace/workspace.module.css';

const column = dataTableColumnHelper<ServiceRow>();

const COLUMNS = [
  column.accessor(({ name }) => textOf(name), { id: 'name', header: 'Name' }),
  column.display({
    id: 'state',
    header: 'State',
    cell: ({ row }) => <StateBadges state={row.original.state} openState={row.original.openState} />,
  }),
  column.accessor(({ editedBy }) => (editedBy ? (editedBy.name ?? UNKNOWN_PERSON) : '—'), {
    id: 'editedBy',
    header: 'Last edited by',
  }),
  column.accessor('updatedAt', {
    header: 'Last updated',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
];

const serviceId = (row: ServiceRow) => row.id;
const NO_SERVICES: readonly ServiceRow[] = [];

function useMessages(error: unknown, canEdit: boolean) {
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  return useMemo(
    () => ({
      empty: canEdit
        ? 'No services yet. Create one to start writing its guide.'
        : 'This workspace has no services yet.',
      noMatches: 'No services match the search or filter.',
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The services couldn't be loaded. Try again in a moment.",
    }),
    [canEdit, isUnavailable],
  );
}

/** The workspace's services a page at a time, each row opening its page. */
function ServiceList({ workspaceId, canEdit }: Readonly<{ workspaceId: string; canEdit: boolean }>) {
  const search = useSearch({ from: '/_app/w/$workspaceId/services' });
  const navigate = useNavigate({ from: '/w/$workspaceId/services' });
  const router = useRouter();
  const query = useMemo(() => serviceListQuery(readTableState(search, SERVICE_LIST_CONFIG).state), [search]);
  const list = useServiceList(workspaceId, query);
  const { data, error, refetch } = list;
  const getRowHref = useCallback(
    ({ id }: ServiceRow) =>
      router.buildLocation({
        to: '/w/$workspaceId/services/$serviceId',
        params: { workspaceId, serviceId: id },
      }).href,
    [router, workspaceId],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  return (
    <DataTable
      caption="Services"
      hideCaption
      columns={COLUMNS}
      rows={data?.items ?? NO_SERVICES}
      getRowId={serviceId}
      getRowHref={getRowHref}
      config={SERVICE_LIST_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={useMessages(error, canEdit)}
    />
  );
}

/** A workspace's Services: every one with its state, and Create service for those who can edit. */
export function ServicesPage({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const access = useWorkspaceAccess(workspaceId);
  const done = useLocation({ select: ({ state }) => state.servicesDone });
  if (!access) return null;
  return (
    <div className={styles.page}>
      <output className={styles.status} aria-label="Service updates">
        {done && <InlineAlert variant="success" description={done} />}
      </output>
      {access.canEdit && <CreateServiceAction workspaceId={workspaceId} />}
      <section aria-label="Services">
        <ServiceList workspaceId={workspaceId} canEdit={access.canEdit} />
      </section>
    </div>
  );
}
