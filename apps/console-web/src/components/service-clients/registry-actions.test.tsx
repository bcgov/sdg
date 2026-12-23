import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ORIGIN_REFUSAL_MESSAGE } from '../../api/http';
import { fakeConsoleApi, nestError, serviceClient } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

const PAGE = '/settings/service-accounts/billing-1';
const DISABLE = '/api/v1/console/service-clients/billing-1/disable';

const originalLocation = window.location;

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: originalLocation });
  vi.restoreAllMocks();
});

function updates() {
  return screen.getByRole('status', { name: 'Registry updates' });
}

/** The badge beside the account's name. */
async function expectBadge(status: string) {
  await waitFor(() => {
    const heading = screen.getByRole('heading', { level: 1, name: 'billing-1' });
    expect(heading.nextElementSibling).toHaveTextContent(new RegExp(`^${status}$`));
  });
}

describe('disable and re-enable (R16, R32)', () => {
  it('disables a client only once core-api confirms, then offers to re-enable it', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt(PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Disabled billing-1.'));
    await expectBadge('Disabled');
    expect(api.callsTo('POST', DISABLE)).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Enable' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Enabled billing-1.'));
    await expectBadge('Enabled');
    expect(api.clients[0]?.enabled).toBe(true);
  });

  it('keeps the row enabled and offers a retry when console-api answers 503 on disable', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('POST', DISABLE, () => nestError(503, 'Service Unavailable'));
    const { router } = renderAt(PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The service is temporarily unavailable');
    expect(alert).toHaveTextContent('Nothing was changed for billing-1');
    await expectBadge('Enabled');
    expect(updates()).toHaveTextContent('');
    expect(router.state.location.pathname).toBe(PAGE);

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Disabled billing-1.'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.callsTo('POST', DISABLE)).toHaveLength(2);
  });

  it('waits for one change before allowing another', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    const pending = Promise.withResolvers<Response>();
    api.refuseNext('POST', DISABLE, () => pending.promise);
    renderAt(PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled());

    pending.resolve(nestError(503, 'Service Unavailable'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed for billing-1');
    expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled();
  });

  it("shows a blocked request, not the not-authorized page, for the origin guard's 403", async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('POST', DISABLE, () => nestError(403, ORIGIN_REFUSAL_MESSAGE, 'Forbidden'));
    const reload = vi.fn<() => void>();
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { reload } });
    const { router } = renderAt(PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The request was blocked');
    expect(router.state.location.pathname).toBe(PAGE);
    await expectBadge('Enabled');
    await userEvent.click(within(alert).getByRole('button', { name: 'Reload the page' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('says another administrator already removed the client (404) and refetches the registry', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt(PAGE);
    await expectBadge('Enabled');
    const listLoads = api.callsTo('GET', '/api/v1/console/service-clients').length;
    api.clients = api.clients.filter(({ clientId }) => clientId !== 'billing-1');

    await userEvent.click(screen.getByRole('button', { name: 'Disable' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'billing-1 was already removed by another administrator',
    );
    await expectBadge('Not registered');
    expect(api.callsTo('GET', '/api/v1/console/service-clients').length).toBeGreaterThan(listLoads);
  });
});
