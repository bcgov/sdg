import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

/** Help for the people in a workspace; `/help` is the platform's. */
export const Route = createFileRoute('/_app/w/$workspaceId/help')({
  staticData: { title: 'Get help', description: 'Guides and support for working in a workspace.' },
  component: WorkspaceHelp,
});

function WorkspaceHelp() {
  return <Text elementType="p">Help for workspaces is not written yet.</Text>;
}
