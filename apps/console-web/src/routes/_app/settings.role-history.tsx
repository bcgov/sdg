import { tableParamKeys, type DataTableSearchChange } from '@repo/design-system/components/data-table';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX } from '../../components/role-history/role-history-format';
import { RoleHistoryTable } from '../../components/role-history/role-history-table';

const HISTORY_KEYS = tableParamKeys(ROLE_HISTORY_CONFIG, ROLE_HISTORY_PREFIX);

export const Route = createFileRoute('/_app/settings/role-history')({
  staticData: {
    title: 'Role history',
    description: 'Every role granted or revoked, who did it and why.',
    parents: [{ label: 'Settings', to: '/settings' }],
  },
  // The history's `h.` cursor and page size, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, HISTORY_KEYS),
  component: RoleHistoryRoute,
});

/** Every grant and revoke, newest first; each row opens the person's page. */
function RoleHistoryRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: '/settings/role-history' });
  const onSearchChange = useCallback<DataTableSearchChange>(
    // A table change keeps the page where it is: the router would otherwise scroll it back to the top.
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  return (
    <RoleHistoryTable
      caption="Grants and revokes, newest first"
      search={search}
      onSearchChange={onSearchChange}
      empty="No role has been granted or revoked yet."
    />
  );
}
