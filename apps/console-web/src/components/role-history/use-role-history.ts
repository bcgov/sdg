import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';

import { fetchPerson, type PersonListQuery } from '../../api/people';
import { listRoleHistory, type RoleHistoryQuery } from '../../api/role-history';

export const roleKeys = {
  /** Everything a grant or revoke can change: the people list's admin column, the history and people's roles. */
  all: ['roles'] as const,
  people: (query: PersonListQuery) => ['roles', 'people', query] as const,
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

export const personQueryOptions = (principalId: string) =>
  queryOptions({ queryKey: roleKeys.person(principalId), queryFn: () => fetchPerson(principalId) });

export function usePerson(principalId: string) {
  return useQuery(personQueryOptions(principalId));
}
