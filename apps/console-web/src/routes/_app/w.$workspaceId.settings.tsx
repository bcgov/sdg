import { createFileRoute } from '@tanstack/react-router';

import { SettingsPage } from '../../components/workspace/settings-page';

/** The workspace's Settings page (R14, R27), for its admins. */
export const Route = createFileRoute('/_app/w/$workspaceId/settings')({
  staticData: { title: 'Settings' },
  component: WorkspaceSettings,
});

function WorkspaceSettings() {
  const { workspaceId } = Route.useParams();
  return <SettingsPage workspaceId={workspaceId} />;
}
