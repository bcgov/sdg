import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearch,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { Member } from '../../api/members';
import { WORKSPACE_ROLE_LABELS } from '../../api/workspaces';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { Link } from '../link';
import { PENDING_LABELS } from '../workspace/member-feedback';
import { MEMBERS_CONFIG, memberListQuery, useMemberList } from '../workspace/use-members';
import { MEMBERS_PREFIX } from './detail-search';

import styles from './platform.module.css';

const column = dataTableColumnHelper<Member>();

/** The workspace Members page's columns (the same ids, so the same sort params), without its controls. */
const COLUMNS = [
  column.accessor('displayName', { id: 'name', header: 'Name' }),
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

const memberId = (member: Member) => member.principalId;
const NO_MEMBERS: readonly Member[] = [];

interface MembersTabProps {
  workspaceId: string;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/**
 * The workspace's members, read only (KTD21): members are managed in one place, inside the workspace, which the link
 * opens. The list is the workspace Members page's query, so it refetches while a row is pending; a pending grant or
 * removal shows as text.
 */
export function MembersTab({ workspaceId, search, onSearchChange }: Readonly<MembersTabProps>) {
  const query = useMemo(() => memberListQuery(readTableState(search, MEMBERS_CONFIG, MEMBERS_PREFIX).state), [search]);
  const list = useMemberList(workspaceId, query);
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
