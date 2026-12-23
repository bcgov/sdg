import { createFileRoute } from '@tanstack/react-router';

import { VersionPage } from '../../components/services/version-page';

export const Route = createFileRoute('/_app/w/$workspaceId/services_/$serviceId_/versions/$versionId')({
  staticData: {
    title: 'Service version',
    isDetail: true,
    parents: [
      { label: 'Services', to: '/w/$workspaceId/services' },
      { label: 'Service', to: '/w/$workspaceId/services/$serviceId' },
    ],
  },
  component: VersionRoute,
});

function VersionRoute() {
  return <VersionPage {...Route.useParams()} />;
}
