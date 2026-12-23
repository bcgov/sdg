import { createFileRoute, Outlet, useChildMatches } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { WORKSPACES_PAGE_KEYS, WorkspacesPage } from '../../components/platform/workspaces-page';

/** Platform › Workspaces: the list's search, status filter, sort and page, and `create`, as plain strings. */
export const Route = createFileRoute('/_app/workspaces')({
  staticData: { title: 'Workspaces', description: 'Every workspace on the platform, and who administers it.' },
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, WORKSPACES_PAGE_KEYS),
  component: WorkspacesRoute,
});

/** The list, or a workspace's detail (the `$workspaceId` child) in its place. */
function WorkspacesRoute() {
  const hasChild = useChildMatches({ select: (matches) => matches.length > 0 });
  return hasChild ? <Outlet /> : <WorkspacesPage />;
}
