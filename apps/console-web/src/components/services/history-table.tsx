import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useCallback, useMemo } from 'react';

import type { ConsoleService, ServiceEvent } from '../../api/services';
import { dateTime } from '../feature-flags/labels';
import { HISTORY_CONFIG, HISTORY_PREFIX } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { Link } from '../link';
import { actorLabel, UNKNOWN_PERSON } from '../role-history/role-labels';
import { serviceHistoryQuery } from './detail-search';
import { eventText } from './labels';
import { useServiceHistory } from './use-services';

const column = dataTableColumnHelper<ServiceEvent>();
const at = (event: ServiceEvent) => dateTime.format(new Date(event.at));

/** Only these steps name a version that stays readable: a discarded draft is gone. */
const KEPT_VERSION: ReadonlySet<ServiceEvent['kind']> = new Set(['published', 'republished']);

function VersionCell({ event, service }: Readonly<{ event: ServiceEvent; service: ConsoleService }>) {
  const { versionId } = event;
  const { id, workspaceId } = service;
  const params = useMemo(
    () => ({ workspaceId, serviceId: id, versionId: versionId ?? '' }),
    [workspaceId, id, versionId],
  );
  if (versionId === null || !KEPT_VERSION.has(event.kind)) return <>—</>;
  return (
    <Link
      to="/w/$workspaceId/services/$serviceId/versions/$versionId"
      params={params}
      size="small"
      aria-label={`View version published ${at(event)}`}
    >
      View version
    </Link>
  );
}

/** When (the row header), what, who did it, and for a published version who wrote it and a link to read it. */
const columnsFor = (service: ConsoleService) => [
  column.accessor('at', {
    id: 'when',
    header: 'When',
    cell: (info) => <time dateTime={info.getValue()}>{at(info.row.original)}</time>,
  }),
  column.accessor(eventText, { id: 'what', header: 'What happened' }),
  column.accessor(actorLabel, { id: 'by', header: 'By' }),
  column.accessor(({ author }) => (author ? (author.name ?? UNKNOWN_PERSON) : '—'), {
    id: 'author',
    header: 'Written by',
  }),
  column.display({
    id: 'version',
    header: 'Version',
    cell: (info) => <VersionCell event={info.row.original} service={service} />,
  }),
];

const eventId = (event: ServiceEvent) => String(event.id);
const NO_EVENTS: readonly ServiceEvent[] = [];
const cursorOf = (id: number | null | undefined) => (id === null || id === undefined ? null : String(id));

const MESSAGES = {
  empty: 'Nothing has happened to this service yet.',
  error: "The history couldn't be loaded. Try again in a moment.",
};

interface HistoryTableProps {
  service: ConsoleService;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/** Every step a service has been through, newest first (R22). */
export function HistoryTable({ service, search, onSearchChange }: Readonly<HistoryTableProps>) {
  const query = useMemo(
    () => serviceHistoryQuery(readTableState(search, HISTORY_CONFIG, HISTORY_PREFIX).state),
    [search],
  );
  const history = useServiceHistory(service.workspaceId, service.id, query);
  const { data, refetch } = history;
  const columns = useMemo(() => columnsFor(service), [service]);
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'cursor' as const, older: cursorOf(data?.older), newer: cursorOf(data?.newer) }),
    [data?.older, data?.newer],
  );
  return (
    <DataTable
      caption="History"
      hideCaption
      columns={columns}
      rows={data?.items ?? NO_EVENTS}
      getRowId={eventId}
      config={HISTORY_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix={HISTORY_PREFIX}
      status={tableStatus(history)}
      onRetry={retry}
      messages={MESSAGES}
    />
  );
}
