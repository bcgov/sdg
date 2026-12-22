import { createFileRoute } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { MembersPage } from '../../components/workspace/members-page';
import { MEMBERS_SEARCH_KEYS } from '../../components/workspace/use-members';

/** The workspace's Members page (R17–R21, R27, R32). */
export const Route = createFileRoute('/_app/w/$workspaceId/members')({
  staticData: { title: 'Members' },
  // The list's search, sort and page, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, MEMBERS_SEARCH_KEYS),
  component: WorkspaceMembers,
});

function WorkspaceMembers() {
  const { workspaceId } = Route.useParams();
  return <MembersPage workspaceId={workspaceId} />;
}
