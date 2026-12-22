import { createFileRoute } from '@tanstack/react-router';

import { OverviewPage } from '../../components/workspace/overview-page';

/** The workspace's Overview page (R27). */
export const Route = createFileRoute('/_app/w/$workspaceId/overview')({
  staticData: { title: 'Overview' },
  component: WorkspaceOverview,
});

function WorkspaceOverview() {
  const { workspaceId } = Route.useParams();
  return <OverviewPage workspaceId={workspaceId} />;
}
