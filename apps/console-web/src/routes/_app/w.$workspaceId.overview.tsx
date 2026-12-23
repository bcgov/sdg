import { createFileRoute } from '@tanstack/react-router';

import { OverviewPage } from '../../components/workspace/overview-page';

export const Route = createFileRoute('/_app/w/$workspaceId/overview')({
  staticData: { title: 'Overview', description: 'What this workspace is for, and what is in it.' },
  component: WorkspaceOverview,
});

function WorkspaceOverview() {
  const { workspaceId } = Route.useParams();
  return <OverviewPage workspaceId={workspaceId} />;
}
