import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { ServiceClientAction, ServiceClientEvent } from '../../api/service-clients';
import { ADMIN, fakeConsoleApi, nestError, serviceClient } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

const HISTORY = '/api/v1/console/service-clients/history';

function event(id: number, clientId: string, action: ServiceClientAction, name = ADMIN.name): ServiceClientEvent {
  const createdAt = new Date(Date.parse('2026-11-02T18:00:00.000Z') + id * 60_000).toISOString();
  return { id, clientId, action, actor: { principalId: ADMIN.id, name }, createdAt };
}

const PAGE = '/settings/service-accounts/billing-1';
const historyGrid = () => screen.findByRole('grid', { name: 'Changes to billing-1, newest first' });
/** Each row's change and actor, without its time. */
const changes = async () =>
  within(await historyGrid())
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('gridcell')
        .slice(-2)
        .map((cell) => cell.textContent),
    );
const historyCalls = (api: ReturnType<typeof fakeConsoleApi>) => api.callsTo('GET', HISTORY).map(({ path }) => path);

describe('service account history (R17)', () => {
  it("lists only the account's events, newest first, with actor names and times", async () => {
    fakeConsoleApi({
      clients: [serviceClient('billing-1')],
      events: [
        event(1, 'billing-1', 'added', 'Grace Hopper'),
        event(2, 'other', 'added'),
        event(3, 'billing-1', 'disabled'),
      ],
    });
    renderAt(PAGE);
    await waitFor(async () =>
      expect(await changes()).toEqual([
        ['Disabled', 'Ada Lovelace'],
        ['Added', 'Grace Hopper'],
      ]),
    );
    const time = (await historyGrid()).querySelector('time');
    expect(time).toHaveAttribute('dateTime', '2026-11-02T18:03:00.000Z');
    expect(time?.textContent).toMatch(/2026/);
  });

  it('pages to older events and back with cursors in the URL', async () => {
    const events = Array.from({ length: 25 }, (_, i) => event(i + 1, 'billing-1', i % 2 ? 'disabled' : 'enabled'));
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')], events });
    const { router } = renderAt(PAGE);
    await waitFor(async () => expect(await changes()).toHaveLength(20));

    await userEvent.click(screen.getByRole('button', { name: /older/i }));
    await waitFor(async () => expect(await changes()).toHaveLength(5));
    expect(router.state.location.search).toEqual({ 'h.before': '6' });
    await userEvent.click(screen.getByRole('button', { name: /newer/i }));
    await waitFor(async () => expect(await changes()).toHaveLength(20));
    expect(historyCalls(api).slice(0, 3)).toEqual([
      `${HISTORY}?clientId=billing-1&limit=20`,
      `${HISTORY}?clientId=billing-1&limit=20&before=6`,
      `${HISTORY}?clientId=billing-1&limit=20&after=5`,
    ]);
  });

  it('records a change made on the page at the top of the history', async () => {
    fakeConsoleApi({ clients: [serviceClient('billing-1')], events: [event(1, 'billing-1', 'added')] });
    renderAt(PAGE);
    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    await waitFor(async () => expect((await changes())[0]).toEqual(['Disabled', 'Ada Lovelace']));
  });

  it('keeps the history of an account that is no longer registered, without its actions', async () => {
    fakeConsoleApi({ events: [event(1, 'billing-1', 'added'), event(2, 'billing-1', 'removed')] });
    renderAt(PAGE);
    expect(await screen.findByText('Not registered')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'billing-1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    await waitFor(async () => expect((await changes()).map(([change]) => change)).toEqual(['Removed', 'Added']));
  });

  it('says there is no history, and offers a retry when it cannot be loaded', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('GET', HISTORY, () => nestError(503, 'Service Unavailable'));
    renderAt(PAGE);
    const grid = within(await historyGrid());
    expect(await grid.findByText('The service is temporarily unavailable. Try again in a moment.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await grid.findByText('billing-1 has no history.')).toBeInTheDocument();
  });

  it('offers a retry when the account cannot be loaded', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('GET', '/api/v1/console/service-clients', () => nestError(503, 'Service Unavailable'));
    renderAt(PAGE);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("This service account couldn't be loaded");
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'billing-1' })).toBeInTheDocument();
  });
});
