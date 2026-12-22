import { createFileRoute } from '@tanstack/react-router';

import { DashboardPage } from '../../components/platform/dashboard-page';

/** Platform › Dashboard (R25, R29, R33), where a platform admin with no workspace lands. */
export const Route = createFileRoute('/_app/dashboard')({
  staticData: { title: 'Dashboard' },
  component: DashboardPage,
});
