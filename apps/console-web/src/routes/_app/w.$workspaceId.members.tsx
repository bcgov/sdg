import { createFileRoute } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { MembersPage } from '../../components/workspace/members-page';
import { MEMBERS_SEARCH_KEYS } from '../../components/workspace/use-members';

export const Route = createFileRoute('/_app/w/$workspaceId/members')({
  staticData: { title: 'Members', description: 'The people who can open this workspace, and what each can do.' },
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, MEMBERS_SEARCH_KEYS),
  component: WorkspaceMembers,
});

function WorkspaceMembers() {
  const { workspaceId } = Route.useParams();
  return <MembersPage workspaceId={workspaceId} />;
}
