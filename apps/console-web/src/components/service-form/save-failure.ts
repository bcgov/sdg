import { ApiError, type ApiErrorKind, apiErrorKind } from '../../api/http';

/** Why a save didn't go through, and what to open in another tab to sort it out. */
export interface SaveFailure {
  readonly title: string;
  readonly description: string;
  readonly opens?: 'draft' | 'service';
}

/** core-api's 409 reasons for a save. */
const CONFLICTS: Readonly<Record<string, SaveFailure>> = {
  'draft-changed': {
    title: 'This draft has changed since you opened it',
    description:
      'Your changes were not saved, so they don’t replace someone else’s. They are still on this page: open the latest draft in a new tab and add them there.',
    opens: 'draft',
  },
  'service-in-review': {
    title: 'This service is in review',
    description:
      'Your changes were not saved, but they are still on this page. Open the service in a new tab, withdraw it from review, then save again.',
    opens: 'service',
  },
};

const FAILURES: Readonly<Partial<Record<ApiErrorKind, SaveFailure>>> = {
  unavailable: {
    // No answer can also mean that it was saved and the answer was lost.
    title: 'Your changes may not have been saved',
    description: 'The service is temporarily unavailable. Your changes are still on this page: save again in a moment.',
  },
  blocked: {
    title: 'The save was blocked',
    description:
      'Your changes are still on this page. Some text, such as pasted code, can be refused. Change it, then save again.',
  },
  forbidden: {
    title: 'You can’t save this service',
    description:
      'Your role may have changed, or the workspace may have been archived. Copy anything you want to keep from this page.',
  },
  'not-found': {
    title: 'This service is no longer in this workspace',
    description: 'It was deleted or moved. Copy anything you want to keep from this page.',
  },
};

/**
 * The failure to show, or null when the page already says why: the session ended, or the caller lost the console.
 * `unplaced` is what a 400 says that no field shows.
 */
export function saveFailure(error: unknown, unplaced: readonly string[]): SaveFailure | null {
  const kind = apiErrorKind(error);
  if (kind === 'session-ended' || kind === 'not-authorized') return null;
  const { reason = '', reasons = [] } = error instanceof ApiError ? error : {};
  const known = CONFLICTS[reason] ?? FAILURES[kind];
  if (known) return known;
  const why = (kind === 'conflict' ? reasons : unplaced).join(' ');
  return {
    title: 'Your changes were not saved',
    description: why || 'Something went wrong. Your changes are still on this page: try saving again.',
  };
}
