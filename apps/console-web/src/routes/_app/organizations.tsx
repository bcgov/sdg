import { createFileRoute, Outlet, useChildMatches } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { ORGANIZATIONS_SEARCH_KEYS } from '../../components/organizations/list-search';
import { OrganizationsPage } from '../../components/organizations/organizations-page';

/** Platform › Organizations: the list's search, filters, sort and page as plain strings. */
export const Route = createFileRoute('/_app/organizations')({
  staticData: { title: 'Organizations', description: 'The public organizations that services can name.' },
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, ORGANIZATIONS_SEARCH_KEYS),
  component: OrganizationsRoute,
});

/** The list, or an organization's page (the `$organizationId` child) in its place. */
function OrganizationsRoute() {
  const hasChild = useChildMatches({ select: (matches) => matches.length > 0 });
  return hasChild ? <Outlet /> : <OrganizationsPage />;
}
