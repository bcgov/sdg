import { createFileRoute } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { SERVICES_SEARCH_KEYS } from '../../components/services/list-search';
import { ServicesPage } from '../../components/services/services-page';

/** A workspace's Services: the list's search, state filter, sort and page as plain strings. */
export const Route = createFileRoute('/_app/w/$workspaceId/services')({
  staticData: {
    title: 'Services',
    description: 'The guides this workspace writes for residents, and where each stands.',
  },
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, SERVICES_SEARCH_KEYS),
  component: WorkspaceServices,
});

function WorkspaceServices() {
  const { workspaceId } = Route.useParams();
  return <ServicesPage key={workspaceId} workspaceId={workspaceId} />;
}
