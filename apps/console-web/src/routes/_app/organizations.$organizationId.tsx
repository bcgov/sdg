import { createFileRoute } from '@tanstack/react-router';

import { OrganizationDetailPage } from '../../components/organizations/organization-detail-page';

export const Route = createFileRoute('/_app/organizations/$organizationId')({
  staticData: { title: 'Organization', isDetail: true, parents: [{ label: 'Organizations', to: '/organizations' }] },
  component: OrganizationRoute,
});

function OrganizationRoute() {
  const { organizationId } = Route.useParams();
  return <OrganizationDetailPage key={organizationId} organizationId={organizationId} />;
}
