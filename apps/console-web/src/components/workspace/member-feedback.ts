import { ApiError } from '../../api/http';
import type { MemberChange } from '../../api/members';
import type { WorkspaceRole } from '../../api/workspaces';
import { failureNotice, type Notice } from '../service-clients/notice';

/** A saved change as the Members page confirms it: done, or saved and waiting for the access service (R4). */
export interface MemberStatus {
  readonly variant: 'success' | 'info';
  readonly text: string;
}

export const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

/** The text badge for a pending row (KTD3): never colour alone. */
export const PENDING_LABELS = { access: 'Access pending', removal: 'Removal pending' } as const;

/** Why the last admin's controls are off (R21, AE3). */
export const LAST_ADMIN_EXPLANATION =
  'A workspace needs at least one admin of its own. Make someone else an admin first.';

export type MemberChangeKind = 'added' | 'role' | 'removed' | 'left';

const DONE: Readonly<Record<MemberChangeKind, (name: string, role: string) => string>> = {
  added: (name, role) => `${name} was added as ${role}.`,
  role: (name, role) => `${name} is now ${role}.`,
  removed: (name) => `${name} was removed from the workspace.`,
  left: () => 'You left the workspace.',
};

const PENDING: Readonly<Record<'access' | 'removal', (name: string) => string>> = {
  access: (name) => `Saved. ${name}'s access is pending: they can't open the workspace until it is applied.`,
  removal: (name) => `Saved. ${name}'s removal is pending: they keep their old access until it is applied.`,
};

/** What a saved change says: pending when OpenFGA hasn't taken it yet (R4, AE6, AE8). */
export function changeStatus(kind: MemberChangeKind, name: string, change: MemberChange): MemberStatus {
  const pending = change.member?.pending;
  if (pending) return { variant: 'info', text: PENDING[pending](name) };
  if (!change.changed) return { variant: 'info', text: `Nothing changed for ${name}.` };
  const role = change.member ? ROLE_LABELS[change.member.role].toLowerCase() : '';
  return { variant: 'success', text: DONE[kind](name, role) };
}

/** core-api's reason on a refused change, if any. */
const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : undefined);

/**
 * The notice for a refused or failed member change, or null when the app already left the page (a 401 or an ejecting
 * 403). `last-admin` explains R21, and `change-in-progress` (someone else's change holds the lock) offers a retry.
 */
export function changeFailure(error: unknown, name: string, retry: () => void): Notice | null {
  const reason = reasonOf(error);
  if (reason === 'last-admin') {
    return { variant: 'warning', title: 'The workspace needs an admin', description: LAST_ADMIN_EXPLANATION };
  }
  if (reason === 'change-in-progress') {
    return {
      variant: 'warning',
      title: 'Another change is in progress',
      description: `Nothing was changed for ${name}. Try again in a moment.`,
      retry,
    };
  }
  if (reason === 'already-member') {
    return { variant: 'warning', title: `${name} is already a member`, description: 'The list now shows them.' };
  }
  if (reason === 'workspace-role-insufficient' || reason === 'workspace-archived') {
    return {
      variant: 'danger',
      title: 'Not authorized',
      description: `Your role in this workspace no longer allows changing members. Nothing was changed for ${name}.`,
    };
  }
  if (error instanceof ApiError && error.kind === 'not-found') {
    return { variant: 'warning', title: `${name} is no longer a member`, description: 'The list now shows who is.' };
  }
  return failureNotice(error, name, retry);
}
