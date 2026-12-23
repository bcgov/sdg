import { createFileRoute } from '@tanstack/react-router';

import type { StringSearch } from '../../components/feature-flags/table-search';
import { serviceParams } from '../../components/services/detail-search';
import { ServicePage } from '../../components/services/service-page';

export const Route = createFileRoute('/_app/w/$workspaceId/services_/$serviceId')({
  staticData: {
    title: 'Service',
    isDetail: true,
    parents: [{ label: 'Services', to: '/w/$workspaceId/services' }],
  },
  // The tab, the version shown and the history's `h.` params, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => serviceParams(search),
  component: ServiceRoute,
});

function ServiceRoute() {
  const { workspaceId, serviceId } = Route.useParams();
  return <ServicePage key={serviceId} workspaceId={workspaceId} serviceId={serviceId} />;
}
