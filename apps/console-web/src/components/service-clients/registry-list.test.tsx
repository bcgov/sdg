import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { currentUserQueryKey } from '../../auth/use-current-user';
import { consoleAdminRequired, fakeConsoleApi, nestError, serviceClient } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

const LIST = '/api/v1/console/service-clients';

const findGrid = () => screen.findByRole('grid', { name: 'Service accounts' });
const rowTexts = async () =>
  within(await findGrid())
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent);

describe('registry list (R16)', () => {
  it('lists every registered client with its status, each row opening its page', async () => {
    fakeConsoleApi({ clients: [serviceClient('billing-1'), serviceClient('reports-2', { enabled: false })] });
    const { router } = renderAt('/settings/service-accounts');
    await screen.findByRole('row', { name: /billing-1/ });
    expect(await rowTexts()).toEqual(['billing-1billing-1 displayEnabled', 'reports-2reports-2 displayDisabled']);
    expect(screen.queryByRole('heading', { name: 'History' })).toBeNull();

    await userEvent.click(screen.getByRole('row', { name: /reports-2/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'reports-2' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/service-accounts/reports-2');
  });

  it('searches, filters and sorts from the URL, and says when nothing matches', async () => {
    fakeConsoleApi({
      clients: [
        serviceClient('billing-1', { displayName: 'Zebra' }),
        serviceClient('billing-2', { displayName: 'Apple' }),
        serviceClient('billing-3', { enabled: false }),
        serviceClient('reports-2'),
      ],
    });
    const { router } = renderAt('/settings/service-accounts?q=BILLING&enabled=true&sort=displayName');
    await screen.findByRole('row', { name: /billing-1/ });
    expect(await rowTexts()).toEqual(['billing-2AppleEnabled', 'billing-1ZebraEnabled']);

    await userEvent.click(screen.getByRole('columnheader', { name: /Client ID/ }));
    await waitFor(async () => expect(await rowTexts()).toEqual(['billing-1ZebraEnabled', 'billing-2AppleEnabled']));
    await router.navigate({ to: '/settings/service-accounts', search: { q: 'nothing' } });
    expect(await within(await findGrid()).findByText('No service accounts match the search or filters.')).toBeVisible();
  });

  it('shows a page at a time, clamping one past the end', async () => {
    const clients = Array.from({ length: 25 }, (_, i) => serviceClient(`client-${i + 1}`));
    fakeConsoleApi({ clients });
    const { router } = renderAt('/settings/service-accounts?page=9');
    expect(await screen.findByText('Showing 21–25 of 25', { selector: ':not(output)' })).toBeInTheDocument();
    expect((await rowTexts())[0]).toMatch(/^client-21/);
    await waitFor(() => expect(router.state.location.search).toEqual({ page: '2' }));
  });

  it('says none are registered yet in a fresh environment', async () => {
    fakeConsoleApi();
    renderAt('/settings/service-accounts');
    expect(await within(await findGrid()).findByText('No service accounts are registered yet.')).toBeInTheDocument();
  });

  it('offers a retry when the list cannot be loaded (503), and stays on the page', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('GET', LIST, () => nestError(503, 'Service Unavailable'));
    const { router } = renderAt('/settings/service-accounts');
    const grid = within(await findGrid());
    expect(
      await grid.findByText("The service accounts couldn't be loaded. Try again in a moment."),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/service-accounts');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('row', { name: /billing-1/ })).toBeInTheDocument();
  });

  it('returns to the sign-in card with "session ended" when console-api answers 401 during a list load (AE3)', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('GET', LIST, () => nestError(401, 'Unauthorized'));
    const { router, queryClient } = renderAt('/settings/service-accounts');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your session ended');
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toEqual({ session: 'ended', returnTo: '/settings/service-accounts' });
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      '/api/auth/login?returnTo=%2Fsettings%2Fservice-accounts',
    );
    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/api/auth/login?returnTo=%2Fsettings%2Fservice-accounts',
    );
  });

  it('keeps the page the administrator was on when several registry calls answer 401', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    const { router } = renderAt('/settings/service-accounts/billing-1');
    const disable = await screen.findByRole('button', { name: 'Disable' });
    await screen.findByText('billing-1 has no history.', { selector: 'p' });
    // The change is saved, then the reloads of both the list and the history are refused.
    api.refuseNext('GET', LIST, () => nestError(401, 'Unauthorized'));
    api.refuseNext('GET', `${LIST}/history`, () => nestError(401, 'Unauthorized'));
    await userEvent.click(disable);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your session ended');
    await waitFor(() => expect(api.callsTo('GET', `${LIST}/history`)).toHaveLength(2));
    expect(router.state.location.search).toEqual({
      session: 'ended',
      returnTo: '/settings/service-accounts/billing-1',
    });
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      '/api/auth/login?returnTo=%2Fsettings%2Fservice-accounts%2Fbilling-1',
    );
  });

  it('shows the not-authorized page when core-api refuses the administrator (403)', async () => {
    const api = fakeConsoleApi();
    api.refuseNext('GET', LIST, consoleAdminRequired);
    const { router } = renderAt('/settings/service-accounts');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You don’t have access to SDG Console' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/not-authorized');
  });

  it('sends a signed-out visitor to the sign-in card and calls no registry route', async () => {
    const api = fakeConsoleApi({ signedIn: false });
    const { router } = renderAt('/settings/service-accounts');
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/api/auth/login?returnTo=%2Fsettings%2Fservice-accounts',
    );
    expect(router.state.location.pathname).toBe('/login');
    await waitFor(() => expect(api.callsTo('GET', '/api/auth/me')).toHaveLength(1));
    expect(api.calls.filter((call) => call.path.startsWith(LIST))).toEqual([]);
  });
});
