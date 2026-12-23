import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import type { ServiceClient } from '../../api/service-clients';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { CLIENT_LIST_CONFIG, clientsPage, statusLabel } from './client-list';
import { useServiceClients } from './use-registry';

const column = dataTableColumnHelper<ServiceClient>();
const COLUMNS = [
  column.accessor('clientId', { header: 'Client ID' }),
  column.accessor('displayName', { header: 'Display name' }),
  column.accessor('enabled', { header: 'Status', cell: (info) => statusLabel(info.getValue()) }),
];

const MESSAGES = {
  empty: 'No service accounts are registered yet.',
  noMatches: 'No service accounts match the search or filters.',
  error: "The service accounts couldn't be loaded. Try again in a moment.",
};

const clientKey = (client: ServiceClient) => client.clientId;
const NO_CLIENTS: readonly ServiceClient[] = [];

/** The registered service accounts, each row opening the account's own page. */
export function ClientTable() {
  const search = useSearch({ from: '/_app/settings/service-accounts' });
  const navigate = useNavigate({ from: '/settings/service-accounts' });
  const router = useRouter();
  const list = useServiceClients();
  const { data: clients = NO_CLIENTS, refetch } = list;
  const page = useMemo(() => clientsPage(clients, readTableState(search, CLIENT_LIST_CONFIG).state), [clients, search]);
  const getRowHref = useCallback(
    ({ clientId }: ServiceClient) =>
      router.buildLocation({ to: '/settings/service-accounts/$clientId', params: { clientId } }).href,
    [router],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    // A table change keeps the page where it is: the router would otherwise scroll it back to the top.
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: page.total, offset: page.offset }),
    [page.total, page.offset],
  );
  return (
    <DataTable
      caption="Service accounts"
      hideCaption
      columns={COLUMNS}
      rows={page.items}
      getRowId={clientKey}
      getRowHref={getRowHref}
      config={CLIENT_LIST_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={MESSAGES}
    />
  );
}
