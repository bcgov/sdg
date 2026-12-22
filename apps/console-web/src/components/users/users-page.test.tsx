import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { consoleAdminRequired, nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const PEOPLE = '/api/v1/console/people';
const GRACE = person('Grace Hopper', 'console-user', { lastSignInAt: '2026-12-03T17:00:00.000Z' });
const RITA = person('Rita Resident', 'resident');
const ROB = person('Rob Resident', 'resident');

async function grid(name: string) {
  const table = await screen.findByRole('grid', { name });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return table;
}
const names = async (name: string) =>
  within(await grid(name))
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);
const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('[role="row"]');

describe('the Users page', () => {
  it('Should show console users by default, with their role, each row linking to the person page', async () => {
    const api = fakeRolesApi({ people: [GRACE, RITA], admins: [adminOf(SIGNED_IN)] });
    renderAt('/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Console users' })).toHaveAttribute('aria-selected', 'true');
    expect(await names('Console users')).toEqual(['Ada Lovelace', 'Grace Hopper']);
    const headers = within(await grid('Console users')).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent?.replace(/[▲▼]/, ''))).toEqual([
      'Name',
      'Email',
      'Last console sign-in',
      'Role',
    ]);
    expect(rowOf('Ada Lovelace')).toHaveTextContent('Console admin');
    expect(rowOf('Grace Hopper')).toHaveTextContent('—');
    expect(rowOf('Grace Hopper')).toHaveTextContent('grace.hopper@example.test');
    expect(rowOf('Grace Hopper')).toHaveAttribute('data-href', `/people/${GRACE.principalId}`);
    expect(api.callsTo('GET', PEOPLE).map((call) => call.path)).toEqual([
      `${PEOPLE}?kind=console&limit=20&offset=0&sort=name&order=asc`,
    ]);
  });

  it('Should offer no grant or revoke actions', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN), adminOf(GRACE)] });
    renderAt('/users');
    await grid('Console users');
    expect(screen.queryByRole('button', { name: /Grant|Revoke/ })).toBeNull();
  });

  it('Should switch to portal users through the URL, without a role column, and back', async () => {
    const api = fakeRolesApi({ people: [GRACE, RITA], admins: [adminOf(SIGNED_IN)] });
    const { router } = renderAt('/users');
    await grid('Console users');

    await userEvent.click(screen.getByRole('tab', { name: 'Portal users' }));
    expect(await names('Portal users')).toEqual(['Rita Resident']);
    expect(router.state.location.search).toEqual({ kind: 'portal' });
    expect(within(await grid('Portal users')).queryByRole('columnheader', { name: /Role/ })).toBeNull();
    expect(rowOf('Rita Resident')).toHaveAttribute('data-href', `/people/${RITA.principalId}`);
    expect(api.callsTo('GET', PEOPLE).at(-1)?.path).toBe(`${PEOPLE}?kind=portal&limit=20&offset=0&sort=name&order=asc`);

    await userEvent.click(screen.getByRole('tab', { name: 'Console users' }));
    expect(await names('Console users')).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(router.state.location.search).toEqual({});
  });

  it('Should open on the portal users from the URL and keep the kind while searching', async () => {
    const api = fakeRolesApi({ people: [RITA, ROB] });
    const { router } = renderAt('/users?kind=portal');
    expect(await names('Portal users')).toEqual(['Rita Resident', 'Rob Resident']);
    expect(screen.getByRole('tab', { name: 'Portal users' })).toHaveAttribute('aria-selected', 'true');

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'rob');

    await waitFor(async () => expect(await names('Portal users')).toEqual(['Rob Resident']));
    expect(router.state.location.search).toMatchObject({ kind: 'portal', q: 'rob' });
    expect(api.callsTo('GET', PEOPLE).at(-1)?.path).toContain('kind=portal');
  });

  it('Should keep the search but start from the first page when switching lists', async () => {
    fakeRolesApi({ people: [RITA, GRACE] });
    const { router } = renderAt('/users?q=r&page=2');
    await grid('Console users');
    await userEvent.click(screen.getByRole('tab', { name: 'Portal users' }));
    await grid('Portal users');
    expect(router.state.location.search).toEqual({ kind: 'portal', q: 'r' });
  });

  it('Should sort by last sign-in, newest first', async () => {
    const api = fakeRolesApi({ people: [GRACE] });
    renderAt('/users');
    await grid('Console users');
    await userEvent.click(screen.getByRole('columnheader', { name: /Last console sign-in/ }));
    await waitFor(async () => expect(await names('Console users')).toEqual(['Grace Hopper', 'Ada Lovelace']));
    expect(api.callsTo('GET', PEOPLE).at(-1)?.path).toContain('sort=lastSignIn&order=desc');
  });

  it('Should say who hasn’t signed in when a list is empty, keeping its search box', async () => {
    fakeRolesApi();
    renderAt('/users?kind=portal');
    expect((await screen.findAllByText('No one has signed in to the portal.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
  });
});

describe('the Users page’s refusals (R9, AE6)', () => {
  it('Should show a retryable "authorization unavailable" when the list answers 503, keeping the session', async () => {
    const api = fakeRolesApi({ people: [GRACE] });
    api.refuseNext('GET', PEOPLE, () => nestError(503, 'Authorization is temporarily unavailable'));
    const { router } = renderAt('/users');
    expect(
      (await screen.findAllByText('Authorization is temporarily unavailable. Try again in a moment.')).length,
    ).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await names('Console users')).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(router.state.location.pathname).toBe('/users');
    expect(api.consoleApi.callsTo('POST', '/api/auth/logout')).toEqual([]);
  });

  it('Should say the list couldn’t be loaded on another failure', async () => {
    fakeRolesApi().refuseNext('GET', PEOPLE, () => nestError(500, 'Internal server error'));
    renderAt('/users?kind=portal');
    expect(
      (await screen.findAllByText("The portal users couldn't be loaded. Try again in a moment.")).length,
    ).toBeGreaterThan(0);
  });

  it('Should go to /not-authorized when the list answers 403 console-admin-required (AE6)', async () => {
    fakeRolesApi().refuseNext('GET', PEOPLE, consoleAdminRequired);
    const { router } = renderAt('/users');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You don’t have access to SDG Console' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/not-authorized');
  });
});
