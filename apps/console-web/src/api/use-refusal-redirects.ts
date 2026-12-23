import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

import { hasUnsavedWork } from '../auth/unsaved-work';
import { currentUserQueryKey } from '../auth/use-current-user';
import { ApiError } from './http';

/**
 * The app-wide refusal handling, for every query and mutation: a 401 sends the administrator to the sign-in card with a
 * "session ended" message, and core-api's 403s that eject from the console (`not-authorized`) to the not-authorized
 * page with core-api's reason, e.g. an admin revoked mid-session or the console closed to staff. Every other refusal,
 * a `forbidden` 403 included, stays with the screen that made the call. A page with unsaved work stays after a 401 too,
 * and says itself how to sign in again (`useHasUnsavedWork`).
 */
export function useRefusalRedirects(): void {
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    const onError = (error: unknown) => {
      if (!(error instanceof ApiError)) return;
      const { pathname, href } = router.state.location;
      if (error.kind === 'session-ended') {
        queryClient.setQueryData(currentUserQueryKey, null);
        if (hasUnsavedWork()) return;
        // A screen's other calls fail the same way once the first has redirected; keep the first page as returnTo.
        if (pathname !== '/login') void router.navigate({ to: '/login', search: { session: 'ended', returnTo: href } });
      } else if (error.kind === 'not-authorized') {
        void router.navigate({ to: '/not-authorized', search: error.reason ? { reason: error.reason } : {} });
      }
    };
    const stopQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    const stopMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [queryClient, router]);
}
