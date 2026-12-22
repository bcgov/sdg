import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { grantAdmin, listAdmins, revokeAdmin, type AdminListQuery } from '../../api/admins';
import { roleKeys } from '../role-history/use-role-history';
import type { ChangeAction } from './change-outcome';

/** The admin list: search by name or email, sortable by name (first), email or when admin was granted (R7). */
export const ADMIN_LIST_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  sortable: { displayName: 'asc', email: 'asc', grantedAt: 'desc' },
  defaultSort: { column: 'displayName', direction: 'asc' },
};

export const ADMIN_LIST_KEYS = tableParamKeys(ADMIN_LIST_CONFIG);

/** core-api's sort column for each sortable column id. */
const SORT_COLUMNS: Readonly<Record<string, string>> = { displayName: 'name', email: 'email', grantedAt: 'grantedAt' };

export function adminListQuery(state: TableState): AdminListQuery {
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    sort: state.sort ? SORT_COLUMNS[state.sort.column] : undefined,
    order: state.sort?.direction,
  };
}

/** One page of the admins; the previous page stays on screen while the next loads. */
export function useAdminList(query: AdminListQuery) {
  return useQuery({
    queryKey: [...roleKeys.admins, query],
    queryFn: () => listAdmins(query),
    placeholderData: keepPreviousData,
  });
}

interface AdminChange {
  readonly principalId: string;
  readonly reason: string;
}

/** A grant or revoke; any answer refetches the admins, the history and people's roles, which it may have changed. */
export function useAdminChange(action: ChangeAction) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ principalId, reason }: AdminChange) =>
      action === 'grant' ? grantAdmin(principalId, reason) : revokeAdmin(principalId, reason),
    onSettled: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}
