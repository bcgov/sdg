import { keepPreviousData, type QueryClient, useQuery } from '@tanstack/react-query';

import { type CodeLists, codeListsQueryOptions } from '../../api/code-lists';
import {
  currentOrganizationsQueryOptions,
  listOrganizations,
  type Organization,
  organizationKeys,
  type OrganizationListQuery,
} from '../../api/organizations';

export function useOrganizationList(query: OrganizationListQuery) {
  return useQuery({
    queryKey: organizationKeys.list(query),
    queryFn: () => listOrganizations(query),
    placeholderData: keepPreviousData,
  });
}

/** What the form's selects offer: the B.C. lists and the organizations one can be part of. */
export interface OrganizationChoices {
  readonly lists: CodeLists;
  readonly organizations: readonly Organization[];
}

export function useOrganizationChoices() {
  const lists = useQuery(codeListsQueryOptions);
  const organizations = useQuery(currentOrganizationsQueryOptions);
  const failed = [lists, organizations].filter(({ isError, data }) => isError && !data);
  const choices: OrganizationChoices | null =
    lists.data && organizations.data ? { lists: lists.data, organizations: organizations.data } : null;
  return {
    choices,
    error: failed[0]?.error ?? null,
    retry: () => failed.forEach(({ refetch }) => void refetch()),
  };
}

/** After a change: the page takes core-api's answer, and every list, page and choice of organizations refetches. */
export function refreshOrganizations(queryClient: QueryClient, changed: Organization): void {
  queryClient.setQueryData(organizationKeys.detail(changed.id), changed);
  void queryClient.invalidateQueries({ queryKey: organizationKeys.all });
}
