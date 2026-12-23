import { tableParamKeys, type DataTableSearchChange } from '@repo/design-system/components/data-table';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { PersonPage } from '../../components/role-history/person-page';
import { ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX } from '../../components/role-history/role-history-format';

const HISTORY_KEYS = tableParamKeys(ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX);

export const Route = createFileRoute('/_app/people/$principalId')({
  staticData: { title: 'Person', isDetail: true, parents: [{ label: 'Users', to: '/users' }] },
  // The person's history's `h.` cursor and page size, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, HISTORY_KEYS),
  component: PersonRoute,
});

function PersonRoute() {
  const { principalId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: '/people/$principalId' });
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  // A remount per person, so one person's history paging never carries over to another's.
  return <PersonPage key={principalId} principalId={principalId} search={search} onSearchChange={onSearchChange} />;
}
