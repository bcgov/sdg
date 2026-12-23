import { tableParamKeys, type DataTableSearchChange } from '@repo/design-system/components/data-table';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

import {
  HISTORY_CONFIG,
  HISTORY_PREFIX,
  stringParams,
  type StringSearch,
} from '../../components/feature-flags/table-search';
import { ClientPage } from '../../components/service-clients/client-page';

const HISTORY_KEYS = tableParamKeys(HISTORY_CONFIG, HISTORY_PREFIX);

export const Route = createFileRoute('/_app/settings/service-accounts/$clientId')({
  staticData: {
    title: 'Service account',
    isDetail: true,
    parents: [
      { label: 'Settings', to: '/settings' },
      { label: 'Service accounts', to: '/settings/service-accounts' },
    ],
  },
  // The history's `h.` cursor and page size, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, HISTORY_KEYS),
  component: ServiceAccountRoute,
});

function ServiceAccountRoute() {
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: '/settings/service-accounts/$clientId' });
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  // A remount per account, so one's notices and dialogs never carry over to another's.
  return <ClientPage key={clientId} clientId={clientId} search={search} onSearchChange={onSearchChange} />;
}
