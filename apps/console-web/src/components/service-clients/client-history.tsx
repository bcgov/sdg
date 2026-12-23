import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { ServiceClientAction, ServiceClientEvent } from '../../api/service-clients';
import { dateTime } from '../feature-flags/labels';
import { HISTORY_CONFIG, HISTORY_PREFIX } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { useClientHistory } from './use-registry';

const ACTION_LABELS: Readonly<Record<ServiceClientAction, string>> = {
  added: 'Added',
  disabled: 'Disabled',
  enabled: 'Enabled',
  removed: 'Removed',
};

const column = dataTableColumnHelper<ServiceClientEvent>();
const COLUMNS = [
  column.accessor('createdAt', {
    id: 'when',
    header: 'When',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
  column.accessor((event) => ACTION_LABELS[event.action], { id: 'change', header: 'Change' }),
  column.accessor((event) => event.actor.name, { id: 'by', header: 'By' }),
];

const eventId = (event: ServiceClientEvent) => String(event.id);
const NO_EVENTS: readonly ServiceClientEvent[] = [];
/** The cursor as the table's URL holds it: an event id, or null at that end. */
const cursorOf = (id: number | null | undefined) => (id === null || id === undefined ? null : String(id));

interface ClientHistoryProps {
  clientId: string;
  /** The page URL's search params as plain strings, and the way to write them. */
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/** Who added, enabled, disabled or removed the account and when, newest first; its params carry the `h.` prefix. */
export function ClientHistory({ clientId, search, onSearchChange }: Readonly<ClientHistoryProps>) {
  const query = useMemo(() => {
    const { cursor, pageSize } = readTableState(search, HISTORY_CONFIG, HISTORY_PREFIX).state;
    return { clientId, limit: pageSize, ...cursor };
  }, [clientId, search]);
  const history = useClientHistory(query);
  const { data, error, refetch } = history;
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'cursor' as const, older: cursorOf(data?.older), newer: cursorOf(data?.newer) }),
    [data?.older, data?.newer],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: `${clientId} has no history.`,
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The history couldn't be loaded. Try again in a moment.",
    }),
    [clientId, isUnavailable],
  );
  return (
    <DataTable
      caption={`Changes to ${clientId}, newest first`}
      columns={COLUMNS}
      rows={data?.items ?? NO_EVENTS}
      getRowId={eventId}
      config={HISTORY_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix={HISTORY_PREFIX}
      status={tableStatus(history)}
      onRetry={retry}
      messages={messages}
    />
  );
}
