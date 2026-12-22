import type { RoleChange } from '../../api/admins';
import { ApiError, apiErrorKind } from '../../api/http';
import { failureNotice, type Notice } from '../service-clients/notice';

export type ChangeAction = 'grant' | 'revoke';

/** What a confirmed answer says on the page: a change made, or nothing to change (R15), which is not a success. */
export interface Outcome {
  readonly variant: 'success' | 'info';
  readonly text: string;
}

export function changeOutcome(action: ChangeAction, name: string, result: RoleChange): Outcome {
  if (action === 'grant') {
    return result.changed
      ? { variant: 'success', text: `Granted console admin to ${name}.` }
      : { variant: 'info', text: `${name} is already a console admin. Nothing was changed.` };
  }
  return result.changed
    ? { variant: 'success', text: `Revoked console admin from ${name}.` }
    : { variant: 'info', text: `${name} isn’t a console admin. Nothing was changed.` };
}

const notAuthorized = (description: string): Notice => ({ variant: 'danger', title: 'Not authorized', description });

/** A 403 other than lacking console admin (KTD10): not authorized for this action, shown in place (R8, R9). */
function forbiddenNotice(reason: string | undefined): Notice {
  if (reason === 'self-revoke') return notAuthorized('You can’t revoke your own console admin.');
  if (reason === 'last-admin') return notAuthorized('The last console admin can’t be revoked.');
  return notAuthorized('You aren’t authorized to make this change.');
}

function conflictNotice(reason: string | undefined, name: string, retry: () => void): Notice {
  if (reason === 'not-console-principal') {
    return {
      variant: 'warning',
      title: `${name} hasn’t signed in to SDG Console`,
      description: 'Only a person who has signed in to the console at least once can be granted console admin.',
    };
  }
  return {
    variant: 'warning',
    title: 'Another change to console admins is in progress',
    description: 'Nothing was changed. Try again in a moment.',
    retry,
  };
}

/**
 * Why a grant or revoke failed, shown in its dialog, which stays open with the reason typed; null when the app has
 * already left the page (a 401, or lacking console admin). A 503 is the retryable "authorization unavailable" (R9).
 */
export function changeFailure(error: unknown, name: string, retry: () => void): Notice | null {
  const reason = error instanceof ApiError ? error.reason : undefined;
  switch (apiErrorKind(error)) {
    case 'forbidden':
      return forbiddenNotice(reason);
    case 'conflict':
      return conflictNotice(reason, name, retry);
    case 'unavailable':
      // core-api answers 503 both before writing and when OpenFGA never confirmed a write it may have made.
      return {
        variant: 'danger',
        title: 'Authorization is temporarily unavailable',
        description: 'The change may not have been made. Check the role history before trying again.',
        retry,
      };
    case 'not-found':
      return { variant: 'warning', title: `${name} wasn’t found`, description: 'They may have been removed.' };
    case 'unexpected':
      if (reason === 'role-change-failed') {
        return { variant: 'danger', title: 'The change was refused', description: 'Nothing was changed.', retry };
      }
      return {
        variant: 'danger',
        title: 'Something went wrong',
        description: 'The change may not have been made. Reload the page to see whether they are a console admin.',
        reload: true,
      };
    default:
      return failureNotice(error, name, retry);
  }
}
