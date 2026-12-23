import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { consoleAdminRequired, fakeConsoleApi, nestError, serviceClient } from '../test-support/fake-console-api';
import { renderAt } from '../test-support/render';
import { ApiError, apiRequest } from './http';

// A 401 or 403 from a registry call is covered with the registry (components/service-clients/registry-list.test.tsx).
describe('refusal redirects', () => {
  it('does not navigate again on a second 401 while already on /login', async () => {
    const { router, queryClient } = renderAt('/login?session=ended&returnTo=%2Fsettings%2Fservice-accounts');
    await screen.findByRole('alert');
    const navigate = vi.spyOn(router, 'navigate');
    await expect(
      queryClient.fetchQuery({
        queryKey: ['late-call'],
        queryFn: () => Promise.reject(new ApiError('session-ended', 401)),
        retry: false,
      }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(navigate).not.toHaveBeenCalled();
    expect(router.state.location.search).toEqual({ session: 'ended', returnTo: '/settings/service-accounts' });
  });
});

describe('a refusal for lacking console admin (AE6, KTD10)', () => {
  it.each([
    ['a query', 'GET', '/api/v1/shared/flags'],
    ['a mutation', 'DELETE', '/api/v1/console/service-clients/billing-1'],
  ])('Should go to /not-authorized when %s answers 403 console-admin-required', async (_label, method, path) => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    const { router, queryClient } = renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    api.refuseNext(method, path, consoleAdminRequired);
    const call = () => apiRequest(path, { method: method === 'GET' ? 'GET' : 'DELETE' });
    if (method === 'GET') {
      await queryClient.fetchQuery({ queryKey: ['any-data-call'], queryFn: call, retry: false }).catch(() => {});
    } else {
      await queryClient
        .getMutationCache()
        .build(queryClient, { mutationFn: call })
        .execute(undefined)
        .catch(() => {});
    }
    await waitFor(() => expect(router.state.location.pathname).toBe('/not-authorized'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You don’t have access to SDG Console' }),
    ).toBeInTheDocument();
  });

  it('Should go to /not-authorized with the reason when a call mid-session answers 403 console-closed (AE1)', async () => {
    const api = fakeConsoleApi();
    const { router, queryClient } = renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    api.refuseNext('GET', '/api/v1/shared/flags', () =>
      nestError(403, 'The console is not open to staff right now', 'Forbidden', 'console-closed'),
    );
    await queryClient
      .fetchQuery({ queryKey: ['closed'], queryFn: () => apiRequest('/api/v1/shared/flags'), retry: false })
      .catch(() => {});
    await waitFor(() => expect(router.state.location.pathname).toBe('/not-authorized'));
    expect(router.state.location.search).toEqual({ reason: 'console-closed' });
    expect(await screen.findByText('SDG Console isn’t open to staff right now.')).toBeInTheDocument();
  });

  it('Should stay on the page with an in-place refusal for 403 platform-admin-required (R11)', async () => {
    const api = fakeConsoleApi();
    const { router, queryClient } = renderAt('/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    const navigate = vi.spyOn(router, 'navigate');
    api.refuseNext('GET', '/api/v1/shared/flags', () =>
      nestError(403, 'Platform admin is required', 'Forbidden', 'platform-admin-required'),
    );
    const error: unknown = await queryClient
      .fetchQuery({ queryKey: ['platform'], queryFn: () => apiRequest('/api/v1/shared/flags'), retry: false })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: 'forbidden', reason: 'platform-admin-required' });
    expect(navigate).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/dashboard');
  });

  it('Should stay on the page for any other 403 (forbidden)', async () => {
    const api = fakeConsoleApi();
    const { router, queryClient } = renderAt('/dashboard');
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    api.refuseNext('GET', '/api/v1/shared/flags', () => nestError(403, 'No', 'Forbidden', 'self-revoke'));
    const error: unknown = await queryClient
      .fetchQuery({ queryKey: ['other-403'], queryFn: () => apiRequest('/api/v1/shared/flags'), retry: false })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: 'forbidden', reason: 'self-revoke' });
    expect(router.state.location.pathname).toBe('/dashboard');
  });
});
