import { createFileRoute } from '@tanstack/react-router';

import { ServiceFormPage } from '../../components/service-form/service-form-page';

export const Route = createFileRoute('/_app/w/$workspaceId/services_/$serviceId_/edit')({
  staticData: {
    title: 'Edit',
    isDetail: true,
    parents: [
      { label: 'Services', to: '/w/$workspaceId/services' },
      { label: 'Service', to: '/w/$workspaceId/services/$serviceId' },
    ],
  },
  component: ServiceEditRoute,
});

function ServiceEditRoute() {
  const { workspaceId, serviceId } = Route.useParams();
  return <ServiceFormPage key={serviceId} workspaceId={workspaceId} serviceId={serviceId} />;
}
