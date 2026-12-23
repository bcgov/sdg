import { createFileRoute, Outlet, useChildMatches } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { CLIENT_LIST_KEYS } from '../../components/service-clients/client-list';
import { RegistryPage } from '../../components/service-clients/registry-page';

export const Route = createFileRoute('/_app/settings/service-accounts')({
  staticData: {
    title: 'Service accounts',
    description:
      'Service accounts listed here, while enabled, may call the gateway with their Keycloak client credentials.',
    parents: [{ label: 'Settings', to: '/settings' }],
  },
  // The list's search, filter, sort and page as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, CLIENT_LIST_KEYS),
  component: ServiceAccountsRoute,
});

/** The list, or an account's own page (the `$clientId` child) in its place. */
function ServiceAccountsRoute() {
  const hasChild = useChildMatches({ select: (matches) => matches.length > 0 });
  return hasChild ? <Outlet /> : <RegistryPage />;
}
