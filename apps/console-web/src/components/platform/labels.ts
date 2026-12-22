import { apiErrorKind } from '../../api/http';
import type { ActivityItem, PlatformRoleEvent, WorkspaceEvent } from '../../api/platform-workspaces';
import type { Workspace } from '../../api/workspaces';
import type { Notice } from '../service-clients/notice';

/** Every role core-api names (R1). A role this console doesn't know shows as its relation and object. */
const ROLE_NAMES: Readonly<Record<string, string>> = {
  'console-admin': 'Console admin',
  'console-staff': 'Console staff',
  'portal-user': 'Portal user',
  'workspace-admin': 'Workspace admin',
  'workspace-editor': 'Workspace editor',
  'workspace-viewer': 'Workspace viewer',
};

export const WORKSPACE_ROLE_LABELS = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' } as const;

export const STATUS_LABELS = { active: 'Active', archived: 'Archived' } as const;

export function roleName(event: PlatformRoleEvent): string {
  return (event.role && ROLE_NAMES[event.role]) ?? `${event.relation} on ${event.object}`;
}

/** The role, and for a workspace role its workspace, e.g. "Workspace admin, Housing Supports". */
export function roleWithWorkspace(event: PlatformRoleEvent): string {
  if (!event.workspace) return roleName(event);
  return `${roleName(event)}, ${event.workspace.name ?? 'a deleted workspace'}`;
}

/** "Granted" or "Revoked", with "(unconfirmed)" while core-api doesn't know whether OpenFGA applied it. */
export function actionName(event: PlatformRoleEvent): string {
  const verb = event.action === 'grant' ? 'Granted' : 'Revoked';
  return event.status === 'unconfirmed' ? `${verb} (unconfirmed)` : verb;
}

const UNKNOWN = 'Someone no longer known';

export const subjectName = (event: PlatformRoleEvent) => event.subject.name ?? UNKNOWN;

/** Who made a change: a person, the system (sign-in or the sync job) or the bootstrap script and its operator. */
export function actorName({ actor }: { actor: { kind: string; name: string | null } }): string {
  if (actor.kind === 'system') return 'System';
  if (actor.kind === 'bootstrap') return actor.name ? `Bootstrap script (${actor.name})` : 'Bootstrap script';
  return actor.name ?? UNKNOWN;
}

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
  const [verb, ...rest] = actionName(event).split(' ');
  const preposition = event.action === 'grant' ? 'to' : 'from';
  return [verb, roleName(event), preposition, subjectName(event), ...rest].join(' ');
}

/**
 * "Archive pending" or "Restore pending" while the workspace's status isn't yet in OpenFGA (R4, KTD3); null once it
 * is. A text badge, never colour alone.
 */
export function pendingLabel(workspace: Pick<Workspace, 'status' | 'sync'>): string | null {
  if (workspace.sync !== 'pending') return null;
  return workspace.status === 'archived' ? 'Archive pending' : 'Restore pending';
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
