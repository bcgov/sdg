import { useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect } from 'react';

import { setUnsavedWork } from '../../auth/unsaved-work';

interface Leaving {
  readonly current: { readonly pathname: string };
  readonly next: { readonly pathname: string };
}

const isLeavingPage = ({ current, next }: Leaving) => current.pathname !== next.pathname;

/**
 * Asks before anything leaves the page while there are changes: a link or the Back button through `isAsking`, and closing
 * or reloading the tab through the browser's own question. Moving to another section of the form is not leaving.
 */
export function useUnsavedChanges(hasChanges: boolean) {
  // Before paint, so a 401 that arrives right after a change already finds the page held.
  useLayoutEffect(() => setUnsavedWork(hasChanges), [hasChanges]);
  useEffect(() => () => setUnsavedWork(false), []);
  const { status, proceed, reset } = useBlocker({
    shouldBlockFn: isLeavingPage,
    disabled: !hasChanges,
    withResolver: true,
  });
  const leave = useCallback(() => proceed?.(), [proceed]);
  const stay = useCallback(() => reset?.(), [reset]);
  return { isAsking: status === 'blocked', leave, stay };
}
