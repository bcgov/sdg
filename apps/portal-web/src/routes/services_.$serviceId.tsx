import { createFileRoute } from '@tanstack/react-router';

import { NotFound } from '../components/not-found';
import { ServiceGuidePage } from '../components/service-guide';

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

// The trailing underscore keeps the guide from nesting under /services, which has no outlet.
export const Route = createFileRoute('/services_/$serviceId')({
  component: ServiceGuideRoute,
});

function ServiceGuideRoute() {
  const { serviceId } = Route.useParams();
  // No service has such an id, and portal-api would answer some of them with a 401 rather than a 404.
  if (!UUID.test(serviceId)) return <NotFound />;
  return <ServiceGuidePage serviceId={serviceId} />;
}
