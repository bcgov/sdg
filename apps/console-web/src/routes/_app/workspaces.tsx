import { createFileRoute, Outlet, useChildMatches } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { WORKSPACE_LIST_KEYS, WorkspacesPage } from '../../components/platform/workspaces-page';

/** Platform › Workspaces (R26): the list's search, status filter, sort and page as plain strings (KTD8). */
export const Route = createFileRoute('/_app/workspaces')({
  staticData: { title: 'Workspaces' },
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, WORKSPACE_LIST_KEYS),
  component: WorkspacesRoute,
});

/** The list, or a workspace's detail (the `$workspaceId` child) in its place. */
function WorkspacesRoute() {
  const hasChild = useChildMatches({ select: (matches) => matches.length > 0 });
  return hasChild ? <Outlet /> : <WorkspacesPage />;
}
