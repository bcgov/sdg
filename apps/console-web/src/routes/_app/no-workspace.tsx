import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

/** The landing for staff with no active workspace (R12). */
export const Route = createFileRoute('/_app/no-workspace')({
  staticData: { title: "You aren't in a workspace yet" },
  component: NoWorkspacePage,
});

function NoWorkspacePage() {
  return (
    <Text elementType="p">
      Ask a workspace admin to add you. Once they do, the workspace appears in the switcher at the top left.
    </Text>
  );
}
