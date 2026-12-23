import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

/** Where the service form goes; until it is built, only the address the service pages link to. */
export const Route = createFileRoute('/_app/w/$workspaceId/services_/$serviceId_/edit')({
  staticData: { title: 'Edit service', parents: [{ label: 'Services', to: '/w/$workspaceId/services' }] },
  component: ServiceEdit,
});

function ServiceEdit() {
  return <Text elementType="p">The service form is not built yet.</Text>;
}
