import type { RoleEvent, RoleName } from '../../api/role-history';

const ROLE_LABELS: ReadonlyMap<string, string> = new Map<RoleName, string>([
  ['console-admin', 'Console admin'],
  ['console-staff', 'Console staff'],
  ['portal-user', 'Portal user'],
  ['workspace-admin', 'Workspace admin'],
  ['workspace-editor', 'Workspace editor'],
  ['workspace-viewer', 'Workspace viewer'],
]);

/**
 * The reason the sync job (`authz-reconcile --repair`) records on the history rows it writes, and core-api gives its
 * `sync-repaired` workspace events.
 */
export const SYNC_REASON = 'authz-reconcile --repair';

/** The roles the system grants at sign-in, with no reason. */
const SIGN_IN_ROLES: ReadonlySet<string> = new Set<RoleName>(['console-staff', 'portal-user']);

export const UNKNOWN_PERSON = 'Someone no longer known';

/** A role's readable name, or the raw name of a role this console doesn't know yet. */
export const roleNameLabel = (role: string): string => ROLE_LABELS.get(role) ?? role;

export const roleLabel = (event: Pick<RoleEvent, 'role' | 'relation' | 'object'>): string =>
  event.role === null ? `${event.relation} on ${event.object}` : roleNameLabel(event.role);

/** The role, and for a workspace role its workspace, e.g. "Workspace admin, Housing Supports". */
export function roleWithWorkspace(event: Pick<RoleEvent, 'role' | 'relation' | 'object' | 'workspace'>): string {
  if (!event.workspace) return roleLabel(event);
  return `${roleLabel(event)}, ${event.workspace.name ?? 'a deleted workspace'}`;
}

/** "Granted" or "Revoked", and "(unconfirmed)" until OpenFGA has the change. */
export function actionLabel(event: Pick<RoleEvent, 'action' | 'status'>): string {
  const verb = event.action === 'grant' ? 'Granted' : 'Revoked';
  return event.status === 'unconfirmed' ? `${verb} (unconfirmed)` : verb;
}

/**
 * What made a change, as far as it can be told: a history row's or workspace event's reason and role say sync job or
 * sign-in.
 */
interface Change {
  readonly actor: { readonly kind: string; readonly name: string | null };
  readonly role?: string | null;
  readonly action?: string;
  readonly reason?: string | null;
}

function systemLabel({ role, action, reason }: Change): string {
  if (reason === SYNC_REASON) return 'System (sync job)';
  const signIn = reason === null && action === 'grant' && role != null && SIGN_IN_ROLES.has(role);
  return signIn ? 'System (sign-in)' : 'System';
}

/** Who made a change: a person, the system (sign-in or the sync job, else plain), or the bootstrap script. */
export function actorLabel(change: Change): string {
  const { actor } = change;
  if (actor.kind === 'system') return systemLabel(change);
  if (actor.kind === 'bootstrap') return actor.name ? `Bootstrap script (${actor.name})` : 'Bootstrap script';
  return actor.name ?? UNKNOWN_PERSON;
}

export const subjectLabel = ({ subject }: Pick<RoleEvent, 'subject'>): string => subject.name ?? UNKNOWN_PERSON;
