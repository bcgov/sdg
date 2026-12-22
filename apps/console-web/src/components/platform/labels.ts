import { apiErrorKind } from '../../api/http';
import type { ActivityItem, WorkspaceEvent } from '../../api/platform-workspaces';
import type { Workspace } from '../../api/workspaces';
import { actionLabel, roleLabel, subjectLabel } from '../role-history/role-labels';
import type { Notice } from '../service-clients/notice';

export const WORKSPACE_ROLE_LABELS = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' } as const;

export const STATUS_LABELS = { active: 'Active', archived: 'Archived' } as const;

const UNKNOWN = 'Someone no longer known';

function workspaceEventText({ kind, before, after }: WorkspaceEvent): string {
  switch (kind) {
    case 'created':
      return `Created as ${after ?? 'a workspace'}`;
    case 'renamed':
      return `Renamed from ${before ?? '(none)'} to ${after ?? '(none)'}`;
    case 'description-changed':
      return after ? `Changed the description to “${after}”` : 'Removed the description';
    case 'archived':
      return 'Archived';
    case 'restored':
      return 'Restored';
    default:
      return 'Access records repaired by the sync job';
  }
}

/** What an Activity item says happened (R28), e.g. "Granted Workspace editor to Priya Patel". */
export function activityText(item: ActivityItem): string {
  if (item.source === 'workspace') return workspaceEventText(item.event);
  const { event } = item;
  const [verb, ...rest] = actionLabel(event).split(' ');
  const preposition = event.action === 'grant' ? 'to' : 'from';
  return [verb, roleLabel(event), preposition, subjectLabel(event), ...rest].join(' ');
}

/**
 * The badge while a workspace's status isn't yet in OpenFGA (R4, KTD3), null once it is: "Archive pending" for an
 * archived one; for an active one "Restore pending" only when the change is known to be a restore (`change`, e.g.
 * just made on this page), else "Changes pending", since a new workspace whose push failed reads the same. A text
 * badge, never colour alone.
 */
export function pendingLabel(
  workspace: Pick<Workspace, 'status' | 'sync'>,
  change?: 'archive' | 'restore',
): string | null {
  if (workspace.sync !== 'pending') return null;
  if (workspace.status === 'archived') return 'Archive pending';
  return change === 'restore' ? 'Restore pending' : 'Changes pending';
}

export const personName = (who: { displayName: string | null }) => who.displayName ?? UNKNOWN;

/** The admins' names, or a dash when there are none. */
export const adminNames = (workspace: Workspace) =>
  workspace.admins.length === 0 ? '—' : workspace.admins.map(personName).join(', ');

/** A refused or failed change to a workspace, or null when the app has already left the page. */
export function changeFailure(error: unknown, name: string, retry?: () => void): Notice | null {
  switch (apiErrorKind(error)) {
    case 'session-ended':
    case 'not-authorized':
      return null;
    case 'unavailable':
      return {
        variant: 'danger',
        title: 'The service is temporarily unavailable',
        description: `Nothing was changed for ${name}. Try again in a moment.`,
        retry,
      };
    case 'forbidden':
      return { variant: 'danger', title: 'Not authorized', description: `You can't change ${name}.` };
    case 'not-found':
      return { variant: 'warning', title: `${name} no longer exists`, description: 'Reload the list of workspaces.' };
    default:
      return {
        variant: 'danger',
        title: 'Something went wrong',
        description: `The change to ${name} may not have been saved. Reload the page to see where it stands.`,
        reload: true,
      };
  }
}
