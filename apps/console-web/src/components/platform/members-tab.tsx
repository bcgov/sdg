import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
  type TableState,
} from '@repo/design-system/components/data-table';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { MemberListQuery, WorkspaceMember } from '../../api/platform-workspaces';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { Link } from '../link';
import { MEMBERS_CONFIG, MEMBERS_PREFIX } from './detail-search';
import { WORKSPACE_ROLE_LABELS } from './labels';
import { useMembers } from './queries';

import styles from './platform.module.css';

const PENDING_LABELS = { access: 'Access pending', removal: 'Removal pending' } as const;

/** core-api's sort column for each sortable column id. */
const SORT_COLUMNS: Readonly<Record<string, string>> = { displayName: 'name', email: 'email', role: 'role' };

function membersQuery(state: TableState): MemberListQuery {
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    sort: state.sort ? SORT_COLUMNS[state.sort.column] : undefined,
    order: state.sort?.direction,
  };
}

const column = dataTableColumnHelper<WorkspaceMember>();

const COLUMNS = [
  column.accessor('displayName', { header: 'Name' }),
  column.accessor((member) => member.email ?? '', { id: 'email', header: 'Email' }),
  column.accessor((member) => WORKSPACE_ROLE_LABELS[member.role], { id: 'role', header: 'Role' }),
  column.display({
    id: 'state',
    header: 'State',
    cell: ({ row }) => {
      const { pending } = row.original;
      return pending ? (
        <span className={`${styles.badge} ${styles.badgePending}`}>{PENDING_LABELS[pending]}</span>
      ) : (
        '—'
      );
    },
  }),
];

const memberId = (member: WorkspaceMember) => member.principalId;
const NO_MEMBERS: readonly WorkspaceMember[] = [];

interface MembersTabProps {
  workspaceId: string;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/**
 * The workspace's members, read only (KTD21): members are managed in one place, inside the workspace, which the link
 * opens. A pending grant or removal shows as text (KTD3).
 */
export function MembersTab({ workspaceId, search, onSearchChange }: Readonly<MembersTabProps>) {
  const query = useMemo(() => membersQuery(readTableState(search, MEMBERS_CONFIG, MEMBERS_PREFIX).state), [search]);
  const list = useMembers(workspaceId, query);
  const { data, error, refetch } = list;
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  const linkParams = useMemo(() => ({ workspaceId }), [workspaceId]);
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: 'This workspace has no members.',
      noMatches: 'No members match the search.',
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The members couldn't be loaded. Try again in a moment.",
    }),
    [isUnavailable],
  );
  return (
    <div className={styles.tabPanel}>
      <Text elementType="p">
        Members are managed inside the workspace.{' '}
        <Link to="/w/$workspaceId/members" params={linkParams}>
          Manage members in the workspace
        </Link>
      </Text>
      <DataTable
        caption="Members"
        hideCaption
        columns={COLUMNS}
        rows={data?.items ?? NO_MEMBERS}
        getRowId={memberId}
        config={MEMBERS_CONFIG}
        paging={paging}
        search={search}
        onSearchChange={onSearchChange}
        prefix={MEMBERS_PREFIX}
        status={tableStatus(list)}
        onRetry={retry}
        messages={messages}
      />
    </div>
  );
}
