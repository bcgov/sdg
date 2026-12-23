import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { currentUserQueryKey } from '../../auth/use-current-user';
import { renderAt } from '../../test-support/render';
import { renderShell } from '../../test-support/shell';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

// A page with no API calls never sees a 401 of its own: the session's end shows up only as the current user going
// null when /api/auth/me is refetched (on window focus once it is stale). Review finding #1.
describe('a session that ends on a signed-in page', () => {
  it('sends the administrator to the sign-in card with the session-ended notice, returning to the page', async () => {
    const { queryClient, router } = await renderShell('/settings');

    await act(async () => {
      queryClient.setQueryData(currentUserQueryKey, null);
    });

    expect(await screen.findByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toMatchObject({ session: 'ended', returnTo: '/settings' });
  });

  it('sends staff there once, from a page in a workspace, without the shell sending them on to their landing', async () => {
    const api = housingServices('editor', []);
    const { queryClient, router } = renderAt(servicesPath);
    await screen.findByRole('heading', { level: 1, name: 'Services' });
    const visited: string[] = [];
    const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      visited.push(toLocation.pathname);
      if (visited.length > 5) throw new Error('the redirects never settle');
    });
    api.signedIn = false;
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
    stop();
    expect(visited).toEqual(['/login']);
  });
});
