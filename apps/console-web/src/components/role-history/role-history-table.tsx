import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { RoleEvent } from '../../api/role-history';
import { dateTime } from '../feature-flags/labels';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX, roleHistoryQuery } from './role-history-format';
import { actionLabel, actorLabel, roleWithWorkspace, subjectLabel } from './role-labels';
import { useRoleHistory } from './use-role-history';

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
  column.accessor((event) => event.reason ?? '', { id: 'reason', header: 'Reason' }),
];

const eventId = (event: RoleEvent) => String(event.id);
const NO_EVENTS: readonly RoleEvent[] = [];

/** The cursor as the table's URL holds it: an event id, or null at that end. */
const cursorOf = (id: number | null | undefined) => (id === null || id === undefined ? null : String(id));

interface RoleHistoryTableProps {
  caption: string;
  /** Only this person's events (R18); every event when omitted (R17). */
  principalId?: string;
  /** The page URL's search params as plain strings, and the way to write them. */
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
  empty: string;
}

/** Each row links to its person's page (R18). */
function usePersonHref() {
  const router = useRouter();
  return useCallback(
    (event: RoleEvent) =>
      router.buildLocation({ to: '/people/$principalId', params: { principalId: event.subject.principalId } }).href,
    [router],
  );
}

/**
 * Grants and revokes, newest first, in a cursor-mode DataTable whose params carry the `h.` prefix (R17, R18). A change
 * core-api hasn't confirmed in OpenFGA yet says "unconfirmed". Off a person's own page, rows link to the person.
 */
export function RoleHistoryTable({
  caption,
  principalId,
  search,
  onSearchChange,
  empty,
}: Readonly<RoleHistoryTableProps>) {
  const query = useMemo(
    () => roleHistoryQuery(readTableState(search, ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX).state, principalId),
    [search, principalId],
  );
  const history = useRoleHistory(query);
  const { data, error, refetch } = history;
  const personHref = usePersonHref();
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'cursor' as const, older: cursorOf(data?.older), newer: cursorOf(data?.newer) }),
    [data?.older, data?.newer],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty,
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The history couldn't be loaded. Try again in a moment.",
    }),
    [empty, isUnavailable],
  );
  return (
    <DataTable
      caption={caption}
      columns={COLUMNS}
      rows={data?.items ?? NO_EVENTS}
      getRowId={eventId}
      getRowHref={principalId ? undefined : personHref}
      config={ROLE_HISTORY_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix={ROLE_HISTORY_PREFIX}
      status={tableStatus(history)}
      onRetry={retry}
      messages={messages}
    />
  );
}
