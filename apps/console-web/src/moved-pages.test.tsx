import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi } from './test-support/fake-console-api';
import { renderAt } from './test-support/render';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('old page URLs, shipped before the pages moved', () => {
  it.each([
    ['/admins?q=ada&page=2', '/users?q=ada&page=2', 'Users'],
    ['/service-clients', '/settings/service-accounts', 'Service accounts'],
    ['/feature-flags?audience=console&sort=key', '/settings/feature-flags?audience=console&sort=key', 'Feature flags'],
    ['/feature-flags/hello_world?tab=history', '/settings/feature-flags/hello_world?tab=history', 'Feature flag'],
    ['/role-history?h.pageSize=10', '/settings/role-history?h.pageSize=10', 'Role history'],
  ])('send %s to %s, keeping the query string', async (from, to, title) => {
    fakeConsoleApi();
    const { router } = renderAt(from);
    await waitFor(() => expect(router.state.location.href).toBe(to));
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    // The old URL is replaced, not kept as a step to go back to.
    expect(router.history.length).toBe(1);
  });

  it('keeps the hash', async () => {
    fakeConsoleApi();
    const { router } = renderAt('/role-history#main-content');
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/role-history'));
    expect(router.state.location.hash).toBe('main-content');
  });

  it('send a signed-out visitor to sign in with the new URL to return to', async () => {
    fakeConsoleApi({ signedIn: false });
    const { router } = renderAt('/admins?q=ada');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toEqual({ returnTo: '/users?q=ada' });
  });
});
