import { DataTable, readTableState, type DataTableSearchChange } from '@repo/design-system/components/data-table';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { Member } from '../../api/members';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { memberColumns, type MemberColumnsContext } from './member-columns';
import { MEMBERS_CONFIG, memberListQuery, useMemberList } from './use-members';

const principalIdOf = (member: Member) => member.principalId;
const NO_MEMBERS: readonly Member[] = [];

interface MembersTableProps {
  readonly workspaceId: string;
  readonly context: MemberColumnsContext;
}

/** The workspace's members a page at a time (KTD17), search, sort and page in the URL. */
export function MembersTable({ workspaceId, context }: MembersTableProps) {
  const search = useSearch({ from: '/_app/w/$workspaceId/members' });
  const navigate = useNavigate({ from: '/w/$workspaceId/members' });
  const query = useMemo(() => memberListQuery(readTableState(search, MEMBERS_CONFIG).state), [search]);
  const list = useMemberList(workspaceId, query);
  const { data, error, refetch } = list;
  const columns = useMemo(() => memberColumns(context), [context]);
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  const messages = useMemo(
    () => ({
      empty: 'This workspace has no members.',
      noMatches: 'No members match the search.',
      error:
        apiErrorKind(error) === 'unavailable'
          ? 'The service is temporarily unavailable. Try again in a moment.'
          : "The members couldn't be loaded. Try again in a moment.",
    }),
    [error],
  );
  return (
    <DataTable
      caption="Members"
      hideCaption
      columns={columns}
      rows={data?.items ?? NO_MEMBERS}
      getRowId={principalIdOf}
      config={MEMBERS_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={messages}
    />
  );
}
