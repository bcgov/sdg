import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { ActivityItem } from '../../api/platform-workspaces';
import { dateTime } from '../feature-flags/labels';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { actorLabel } from '../role-history/role-labels';
import { ACTIVITY_CONFIG, ACTIVITY_PREFIX } from './detail-search';
import { activityText } from './labels';
import { useActivity } from './queries';

import styles from './platform.module.css';

const column = dataTableColumnHelper<ActivityItem>();

const COLUMNS = [
  column.accessor((item) => item.event.createdAt, {
    id: 'when',
    header: 'When',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
  column.accessor(activityText, { id: 'what', header: 'What happened' }),
  column.accessor((item) => actorLabel(item.event), { id: 'by', header: 'By' }),
];

const itemId = (item: ActivityItem) => item.cursor;
const NO_ITEMS: readonly ActivityItem[] = [];

interface ActivityTabProps {
  workspaceId: string;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/** The workspace's events and its role changes together, newest first, through core-api's cursors (R28). */
export function ActivityTab({ workspaceId, search, onSearchChange }: Readonly<ActivityTabProps>) {
  const query = useMemo(() => {
    const { cursor, pageSize } = readTableState(search, ACTIVITY_CONFIG, ACTIVITY_PREFIX).state;
    return {
      limit: pageSize,
      before: cursor && 'before' in cursor ? cursor.before : undefined,
      after: cursor && 'after' in cursor ? cursor.after : undefined,
    };
  }, [search]);
  const activity = useActivity(workspaceId, query);
  const { data, error, refetch } = activity;
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'cursor' as const, older: data?.older ?? null, newer: data?.newer ?? null }),
    [data?.older, data?.newer],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: 'Nothing has happened in this workspace yet.',
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The activity couldn't be loaded. Try again in a moment.",
    }),
    [isUnavailable],
  );
  return (
    <div className={styles.tabPanel}>
      <DataTable
        caption="Activity"
        hideCaption
        columns={COLUMNS}
        rows={data?.items ?? NO_ITEMS}
        getRowId={itemId}
        config={ACTIVITY_CONFIG}
        paging={paging}
        search={search}
        onSearchChange={onSearchChange}
        prefix={ACTIVITY_PREFIX}
        status={tableStatus(activity)}
        onRetry={retry}
        messages={messages}
      />
    </div>
  );
}
