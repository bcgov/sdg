import type { TableConfig, TableState } from '@repo/design-system/components/data-table';

import type { RoleEvent, RoleHistoryQuery, RoleName } from '../../api/role-history';
import { HISTORY_CONFIG } from '../feature-flags/table-search';

export const ROLE_LABELS: Readonly<Record<RoleName, string>> = {
  'console-admin': 'Console admin',
  'portal-user': 'Portal user',
};

/** The role's name, or the raw relation and object for a role this console doesn't know. */
export const roleLabel = (event: RoleEvent) =>
  event.role ? ROLE_LABELS[event.role] : `${event.relation} on ${event.object}`;

/** "Granted" or "Revoked", and "(unconfirmed)" while core-api doesn't know whether OpenFGA applied it (KTD7). */
export function actionLabel(event: RoleEvent): string {
  const verb = event.action === 'grant' ? 'Granted' : 'Revoked';
  return event.status === 'unconfirmed' ? `${verb} (unconfirmed)` : verb;
}

/** Who made the change: an admin's name, the system at sign-in, or the bootstrap script and its operator. */
export function actorLabel({ actor }: RoleEvent): string {
  if (actor.kind === 'system') return 'System (sign-in)';
  if (actor.kind === 'bootstrap') return actor.name ? `Bootstrap script (${actor.name})` : 'Bootstrap script';
  return actor.name ?? 'Someone no longer known';
}

export const subjectLabel = ({ subject }: RoleEvent) => subject.name ?? 'Someone no longer known';

/** The history pages through cursors (event ids), as a flag's history does; its params carry the `h.` prefix. */
export const ROLE_HISTORY_CONFIG: TableConfig = HISTORY_CONFIG;
export { HISTORY_PREFIX as ROLE_HISTORY_PREFIX } from '../feature-flags/table-search';

export function roleHistoryQuery(state: TableState, principalId?: string): RoleHistoryQuery {
  const { cursor } = state;
  return {
    limit: state.pageSize,
    before: cursor && 'before' in cursor ? cursor.before : undefined,
    after: cursor && 'after' in cursor ? cursor.after : undefined,
    ...(principalId ? { principalId } : {}),
  };
}
