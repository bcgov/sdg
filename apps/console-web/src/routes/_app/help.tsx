import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

import { useShellState } from '../../components/app-shell/use-shell-state';

/** The platform's help, and the only help for staff who aren't in a workspace yet; a workspace has its own. */
export const Route = createFileRoute('/_app/help')({
  staticData: { title: 'Get help', description: 'Guides and support for SDG Console.' },
  component: HelpPage,
});

function HelpPage() {
  const shell = useShellState();
  const isPlatform = shell.status === 'ready' && shell.mode.mode === 'platform';
  return (
    <Text elementType="p">
      {isPlatform ? 'Help for platform administration' : 'Help for SDG Console'} is not written yet.
    </Text>
  );
}
