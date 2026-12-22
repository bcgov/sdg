import { createFileRoute } from '@tanstack/react-router';

/** The workspace's Members page (R27). A placeholder until its page is built (U11). */
export const Route = createFileRoute('/_app/w/$workspaceId/members')({
  staticData: { title: 'Members' },
  component: () => null,
});
