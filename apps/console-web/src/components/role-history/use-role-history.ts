import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { fetchPerson } from '../../api/people';
import { listRoleHistory, type RoleHistoryQuery } from '../../api/role-history';

export const roleKeys = {
  /** Everything a grant or revoke can change: the admin list, the history and people's roles. */
  all: ['roles'] as const,
  admins: ['roles', 'admins'] as const,
  history: ['roles', 'history'] as const,
  historyPage: (query: RoleHistoryQuery) => ['roles', 'history', query] as const,
  person: (principalId: string) => ['roles', 'person', principalId] as const,
};

/** One page of the role history, or one person's, by its cursor; the previous page stays while the next loads. */
export function useRoleHistory(query: RoleHistoryQuery) {
  return useQuery({
    queryKey: roleKeys.historyPage(query),
    queryFn: () => listRoleHistory(query),
    placeholderData: keepPreviousData,
  });
}

export function usePerson(principalId: string) {
  return useQuery({ queryKey: roleKeys.person(principalId), queryFn: () => fetchPerson(principalId) });
}
