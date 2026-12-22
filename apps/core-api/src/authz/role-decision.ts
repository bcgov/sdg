import type { RoleAssignmentAction, WorkspaceMember } from '@repo/database';

import type { GlobalView } from './role-store.js';
import { ROLES, workspaceRoleOf, type RoleName, type WorkspaceRoleName } from './roles.js';

/**
 * `self-revoke`: revoking your own console admin. `last-admin`: it would leave console admin, or a workspace,
 * without an active admin. `not-console-principal`: a console role for someone who never signed in to the
 * console. `actor-role-required`: the actor doesn't hold, in the tables, the role the change needs, e.g. their
 * own removal is pending. `workspace-archived`: the workspace is archived, so its members can't change until it is
 * restored, even while OpenFGA doesn't have the archive yet.
 */
export type RoleRefusal =
  | 'self-revoke'
  | 'last-admin'
  | 'not-console-principal'
  | 'actor-role-required'
  | 'workspace-archived';

/** One history row a change records. */
export interface HistoryEntry {
  action: RoleAssignmentAction;
  role: RoleName;
}

/**
 * What a change does: nothing (`unchanged`: already saved as asked and in OpenFGA), nothing because a rule
 * refused it, or save `held` (the person's role on the object afterwards, null for none) and record `history`.
 */
export type Decision =
  | { kind: 'unchanged' }
  | { kind: 'refused'; reason: RoleRefusal }
  | { kind: 'proceed'; history: HistoryEntry[]; held: RoleName | null };

const UNCHANGED: Decision = { kind: 'unchanged' };
const LAST_ADMIN: Decision = { kind: 'refused', reason: 'last-admin' };

/**
 * A global role. A grant already active and in OpenFGA, or a revoke of a role not held, is unchanged; one waiting for
 * OpenFGA is saved and pushed again. Revoking console admin from its last active holder is refused; pending
 * removals don't count.
 */
export function decideGlobal(action: RoleAssignmentAction, role: RoleName, view: GlobalView): Decision {
  const { subject, holders } = view;
  if (action === 'grant') {
    if (subject.state === 'active' && subject.synced) return UNCHANGED;
    return { kind: 'proceed', history: [{ action, role }], held: role };
  }
  if (subject.state === 'none') return UNCHANGED;
  if (ROLES[role].keepsHolder && subject.state === 'active' && holders.size <= 1) return LAST_ADMIN;
  return { kind: 'proceed', history: [{ action, role }], held: null };
}

/**
 * A workspace role. A grant sets the member's one role: a change of role records the old role's revoke and
 * the new role's grant. A revoke removes the membership only when it is the member's role. Demoting or removing the
 * workspace's only active admin is refused, whoever asks (leaving included).
 */
export function decideMember(
  action: RoleAssignmentAction,
  role: WorkspaceRoleName,
  member: WorkspaceMember | undefined,
  activeAdmins: number,
): Decision {
  const memberRole = member && workspaceRoleOf(member.role);
  const current = member?.state === 'active' ? memberRole : undefined;
  const soleAdmin = current === 'workspace-admin' && activeAdmins <= 1;
  if (action === 'grant') {
    if (current === role && member?.sync === 'synced') return UNCHANGED;
    if (soleAdmin && role !== 'workspace-admin') return LAST_ADMIN;
    const history: HistoryEntry[] =
      current && current !== role
        ? [
            { action: 'revoke', role: current },
            { action, role },
          ]
        : [{ action, role }];
    return { kind: 'proceed', history, held: role };
  }
  if (memberRole !== role) return UNCHANGED;
  if (soleAdmin) return LAST_ADMIN;
  return { kind: 'proceed', history: [{ action, role }], held: null };
}
