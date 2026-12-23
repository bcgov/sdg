import { Heading } from '@repo/design-system/components/heading';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { ApiError } from '../../api/http';
import { myWorkspacesQueryOptions, WORKSPACE_REFUSALS, type WorkspaceRefusal } from '../../api/workspaces';
import { landingFor, readLastWorkspace } from '../../landing';
import { Link } from '../link';

/** Why a workspace page was refused: one of core-api's workspace refusals, or no such workspace. */
export type NoAccessReason = WorkspaceRefusal | 'not-found';

const REFUSAL_REASONS: readonly (string | undefined)[] = WORKSPACE_REFUSALS;
const isWorkspaceRefusal = (reason: string | undefined): reason is WorkspaceRefusal => REFUSAL_REASONS.includes(reason);

/** The in-place reason for a refused workspace call, or null when the refusal isn't about the workspace. */
export function noAccessReasonOf(error: unknown): NoAccessReason | null {
  if (!(error instanceof ApiError)) return null;
  if (error.kind === 'not-found') return 'not-found';
  return error.kind === 'forbidden' && isWorkspaceRefusal(error.reason) ? error.reason : null;
}

const COPY: Readonly<Record<NoAccessReason, { title: string; description: string }>> = {
  'workspace-archived': {
    title: 'This workspace has been archived',
    description: 'A platform admin archived it, so its pages are closed until it is restored.',
  },
  'workspace-not-member': {
    title: "You're not a member of this workspace",
    description: 'You may have been removed from it. A workspace admin can add you again.',
  },
  'workspace-role-insufficient': {
    title: "Your role doesn't include this page",
    description: 'Your role in this workspace changed, or never allowed this page. A workspace admin can change it.',
  },
  'not-found': {
    title: "This workspace doesn't exist",
    description: 'Check the link, or choose a workspace from the switcher.',
  },
};

/** Where to go instead: the next workspace, Platform › Dashboard for an admin, or the "ask to be added" page. */
function NextLink({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const { data } = useQuery(myWorkspacesQueryOptions);
  const next = useMemo(() => (data ? landingFor(data, readLastWorkspace(), workspaceId) : null), [data, workspaceId]);
  const params = useMemo(() => ({ workspaceId: next?.kind === 'workspace' ? next.workspaceId : '' }), [next]);
  if (!data || !next) return null;
  if (next.kind === 'workspace') {
    const name = data.workspaces.find((workspace) => workspace.id === next.workspaceId)?.name ?? 'your next workspace';
    return (
      <Link to="/w/$workspaceId/overview" params={params}>
        Go to {name}
      </Link>
    );
  }
  if (next.kind === 'dashboard') return <Link to="/dashboard">Go to the Platform dashboard</Link>;
  return <Link to="/no-workspace">See how to join a workspace</Link>;
}

interface NoAccessProps {
  readonly reason: NoAccessReason;
  readonly workspaceId: string;
}

/**
 * The "no access to this workspace" page, shown in place of a workspace page core-api refused: it names why
 * (archived, removed, or a role that no longer allows the page) and links to the caller's next workspace.
 */
export function NoAccess({ reason, workspaceId }: NoAccessProps) {
  const { title, description } = COPY[reason];
  return (
    <section aria-labelledby="no-access-title">
      <Heading level={2} id="no-access-title">
        {title}
      </Heading>
      <Text elementType="p">{description}</Text>
      <NextLink workspaceId={workspaceId} />
    </section>
  );
}
