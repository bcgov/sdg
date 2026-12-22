import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

import { HelloWorld } from '../../components/hello-world';

/** Platform › Dashboard (R25, R29), where a platform admin with no workspace lands. */
export const Route = createFileRoute('/_app/dashboard')({
  staticData: { title: 'Dashboard' },
  component: DashboardPage,
});

function DashboardPage() {
  return (
    <>
      <Text elementType="p">There is nothing on the dashboard yet.</Text>
      <HelloWorld />
    </>
  );
}
