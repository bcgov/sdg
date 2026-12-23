import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  tableParamKeys,
  type DataTableSearchChange,
  type TableConfig,
  type TableState,
} from '@repo/design-system/components/data-table';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { WorkspaceListQuery } from '../../api/platform-workspaces';
import type { Workspace } from '../../api/workspaces';
import { dateTime } from '../feature-flags/labels';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { CreateWorkspaceAction } from './create-workspace-dialog';
import { adminNames, STATUS_LABELS } from './labels';
import { useWorkspaceList } from './queries';
import { StatusBadges } from './status-badges';

import styles from './platform.module.css';

/** Search by name, filter by status, sort by name (first) or creation, newest first. */
export const WORKSPACE_LIST_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  filters: [
    {
      key: 'status',
      label: 'Status',
      options: (['active', 'archived'] as const).map((value) => ({ value, label: STATUS_LABELS[value] })),
    },
  ],
  sortable: { name: 'asc', createdAt: 'desc' },
  defaultSort: { column: 'name', direction: 'asc' },
};

/** `create=true` opens the Create workspace dialog, so the workspace switcher can link to it. */
const CREATE_KEY = 'create';
/** The page's params: the list's and the dialog's. */
export const WORKSPACES_PAGE_KEYS = [...tableParamKeys(WORKSPACE_LIST_CONFIG), CREATE_KEY];

export function workspaceListQuery(state: TableState): WorkspaceListQuery {
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    status: state.filters['status'],
    sort: state.sort?.column,
    order: state.sort?.direction,
  };
}

const column = dataTableColumnHelper<Workspace>();

const COLUMNS = [
  column.accessor('name', { header: 'Name' }),
  column.accessor(adminNames, { id: 'admins', header: 'Admins' }),
  column.accessor('memberCount', { header: 'Members' }),
  column.display({ id: 'status', header: 'Status', cell: (info) => <StatusBadges workspace={info.row.original} /> }),
  column.accessor('createdAt', {
    header: 'Created',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
];

const workspaceId = (workspace: Workspace) => workspace.id;
const NO_WORKSPACES: readonly Workspace[] = [];

/** Every workspace a page at a time, with search, the status filter, sort and page in the URL. */
function WorkspaceList() {
  const search = useSearch({ from: '/_app/workspaces' });
  const navigate = useNavigate({ from: '/workspaces' });
  const router = useRouter();
  const query = useMemo(() => workspaceListQuery(readTableState(search, WORKSPACE_LIST_CONFIG).state), [search]);
  const list = useWorkspaceList(query);
  const { data, error, refetch } = list;
  const getRowHref = useCallback(
    (workspace: Workspace) =>
      router.buildLocation({ to: '/workspaces/$workspaceId', params: { workspaceId: workspace.id } }).href,
    [router],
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
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: 'No workspaces yet. Create one to give a team its own space.',
      noMatches: 'No workspaces match the search or filter.',
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The workspaces couldn't be loaded. Try again in a moment.",
    }),
    [isUnavailable],
  );
  return (
    <DataTable
      caption="Workspaces"
      hideCaption
      columns={COLUMNS}
      rows={data?.items ?? NO_WORKSPACES}
      getRowId={workspaceId}
      getRowHref={getRowHref}
      config={WORKSPACE_LIST_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={messages}
    />
  );
}

/** Whether the URL has the Create workspace dialog open, and the way to open and close it. */
function useCreateDialog() {
  const search = useSearch({ from: '/_app/workspaces' });
  const navigate = useNavigate({ from: '/workspaces' });
  const setOpen = useCallback(
    (isOpen: boolean) => {
      const { [CREATE_KEY]: _create, ...rest } = stringParams(search);
      const next = isOpen ? { ...rest, [CREATE_KEY]: 'true' } : rest;
      // Closing replaces the entry, so Back never reopens the dialog.
      void navigate({ search: next, replace: !isOpen, resetScroll: false });
    },
    [navigate, search],
  );
  return { isOpen: search[CREATE_KEY] === 'true', setOpen };
}

/**
 * Platform › Workspaces: every workspace with its admins, member count and status, each row opening its
 * detail, and Create workspace, which an empty list offers too. The app shell shows the title as the page's `h1`.
 */
export function WorkspacesPage() {
  const { isOpen, setOpen } = useCreateDialog();
  return (
    <div className={styles.page}>
      <CreateWorkspaceAction isOpen={isOpen} onOpenChange={setOpen} />
      <section aria-label="Workspaces">
        <WorkspaceList />
      </section>
    </div>
  );
}
