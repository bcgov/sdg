import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ADMIN, consoleAdminRequired, nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const ADMINS = '/api/v1/console/admins';
const GRACE = person('Grace Hopper', 'console-user');
const ALAN = person('Alan Turing', 'console-user');
const RESIDENT = person('Rita Resident', 'resident');

const updates = () => screen.getByRole('status', { name: 'Console admin updates' });

async function adminsGrid() {
  const grid = await screen.findByRole('grid', { name: 'Console admins' });
  await waitFor(() => expect(grid.closest('[aria-busy="true"]')).toBeNull());
  return grid;
}
const names = async () =>
  within(await adminsGrid())
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);

/** Opens the grant dialog, finds `who` and picks them. */
async function chooseToGrant(who: string, typed: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Grant console admin' }));
  const dialog = await screen.findByRole('dialog', { name: 'Grant console admin' });
  await userEvent.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), typed);
  await userEvent.click(await within(dialog).findByRole('button', { name: new RegExp(`^${who}`) }));
  return dialog;
}

async function openRevoke(name: string) {
  await adminsGrid();
  await userEvent.click(screen.getByRole('button', { name: `Revoke console admin from ${name}` }));
  return screen.findByRole('dialog', { name: `Revoke console admin from ${name}?` });
}

const reasonBox = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: /Reason/ });

describe('the console admin page (R7, R8)', () => {
  it('Should list the admins by name, each row linking to the person page', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN, null)] });
    renderAt('/admins');
    expect(await screen.findByRole('heading', { level: 1, name: 'Console admins' })).toBeInTheDocument();
    expect(await names()).toEqual(['Ada Lovelace', 'Grace Hopper']);
    const row = screen.getByRole('rowheader', { name: 'Grace Hopper' }).closest('[role="row"]');
    expect(row).toHaveAttribute('data-href', `/people/${GRACE.principalId}`);
    expect(row).toHaveTextContent('grace.hopper@example.test');
    expect(screen.getByRole('rowheader', { name: 'Ada Lovelace' }).closest('[role="row"]')).toHaveTextContent(
      'Not recorded',
    );
    expect(api.callsTo('GET', ADMINS).map((call) => call.path)).toEqual([
      `${ADMINS}?limit=20&offset=0&sort=name&order=asc`,
    ]);
  });

  it('Should grant with a reason, add the admin to the list and confirm it', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), '  Joined the platform team ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));

    await waitFor(() => expect(updates()).toHaveTextContent('Granted console admin to Grace Hopper.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await names()).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(api.callsTo('PUT', `${ADMINS}/${GRACE.principalId}`)[0]?.body).toEqual({
      reason: 'Joined the platform team',
    });
  });

  it('Should refuse a blank reason before sending anything', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), '   ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));
    expect(await within(dialog).findByText('Enter a reason for the access review.')).toBeInTheDocument();
    expect(reasonBox(dialog)).toHaveAttribute('aria-invalid', 'true');
    expect(api.callsTo('PUT', `${ADMINS}/${GRACE.principalId}`)).toEqual([]);
  });

  it('Should say "already a console admin", not success, when the grant changes nothing (R15)', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] }).refuseNext(
      'PUT',
      `${ADMINS}/${GRACE.principalId}`,
      () => Response.json({ changed: false }),
    );
    renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), 'Covering on-call');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Grace Hopper is already a console admin.'));
    expect(updates()).not.toHaveTextContent('Granted');
  });

  it('Should keep the dialog and the reason on a 409 change-in-progress, and retry with the same reason', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    const path = `${ADMINS}/${GRACE.principalId}`;
    api.refuseNext('PUT', path, () => nestError(409, 'busy', 'Conflict', 'change-in-progress'));
    renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), 'Joined the team');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Another change to console admins is in progress');
    expect(alert).toHaveTextContent('Try again in a moment.');
    expect(reasonBox(dialog)).toHaveValue('Joined the team');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Granted console admin to Grace Hopper.'));
    expect(api.callsTo('PUT', path).map((call) => call.body)).toEqual([
      { reason: 'Joined the team' },
      { reason: 'Joined the team' },
    ]);
  });

  it('Should say a person who never signed in to the console can’t be granted (409 not-console-principal)', async () => {
    const api = fakeRolesApi({ people: [RESIDENT], admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('POST', '/api/v1/console/people/search', () => Response.json({ results: [RESIDENT], more: false }));
    renderAt('/admins');
    const dialog = await chooseToGrant('Rita Resident', 'rita');
    await userEvent.type(reasonBox(dialog), 'Needs access');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Rita Resident' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Rita Resident hasn’t signed in to SDG Console');
  });

  it('Should show a retryable "authorization unavailable" in the dialog on a 503, keeping the session (R9)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('PUT', `${ADMINS}/${GRACE.principalId}`, () =>
      nestError(503, 'Authorization is temporarily unavailable', 'Service Unavailable'),
    );
    const { router } = renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), 'Joined');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Authorization is temporarily unavailable');
    // core-api also answers 503 when OpenFGA took the write but never confirmed it, so the dialog promises nothing.
    expect(alert).toHaveTextContent('The change may not have been made. Check the role history before trying again.');
    expect(alert).not.toHaveTextContent('Nothing was changed');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admins');
    expect(api.consoleApi.signedIn).toBe(true);
  });

  it('Should say nothing changed when OpenFGA refused the change (500 role-change-failed)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('PUT', `${ADMINS}/${GRACE.principalId}`, () =>
      nestError(500, 'OpenFGA refused the change; nothing changed', 'Internal Server Error', 'role-change-failed'),
    );
    renderAt('/admins');
    const dialog = await chooseToGrant('Grace Hopper', 'grace');
    await userEvent.type(reasonBox(dialog), 'Joined');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Grace Hopper' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('The change was refused');
    expect(alert).toHaveTextContent('Nothing was changed.');
    expect(alert).not.toHaveTextContent('may not have been made');
  });
});

describe('revoking console admin (R8, AE4)', () => {
  it('Should revoke with a reason and drop the admin from the list', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    renderAt('/admins');
    const dialog = await openRevoke('Grace Hopper');
    await userEvent.type(reasonBox(dialog), 'Left the team');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke console admin' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Revoked console admin from Grace Hopper.'));
    expect(await names()).toEqual(['Ada Lovelace']);
    expect(api.callsTo('DELETE', `${ADMINS}/${GRACE.principalId}`)[0]?.body).toEqual({ reason: 'Left the team' });
  });

  it('Should refuse revoking yourself with "not authorized" in place, staying on the page (AE4)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    const { router } = renderAt('/admins');
    const dialog = await openRevoke(ADMIN.name);
    await userEvent.type(reasonBox(dialog), 'Testing');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke console admin' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Not authorized');
    expect(alert).toHaveTextContent('You can’t revoke your own console admin.');
    expect(router.state.location.pathname).toBe('/admins');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.admins.map((admin) => admin.displayName)).toEqual(['Grace Hopper', 'Ada Lovelace']);
    expect(api.events).toEqual([]);
  });

  it('Should say the last admin can’t be revoked (403 last-admin)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(ALAN)] });
    api.refuseNext('DELETE', `${ADMINS}/${GRACE.principalId}`, () =>
      nestError(403, 'The last admin cannot be revoked', 'Forbidden', 'last-admin'),
    );
    renderAt('/admins');
    const dialog = await openRevoke('Grace Hopper');
    await userEvent.type(reasonBox(dialog), 'Left');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke console admin' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The last console admin can’t be revoked.');
  });

  it('Should say the person isn’t an admin when the revoke changes nothing (R15)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    api.refuseNext('DELETE', `${ADMINS}/${GRACE.principalId}`, () => Response.json({ changed: false }));
    renderAt('/admins');
    const dialog = await openRevoke('Grace Hopper');
    await userEvent.type(reasonBox(dialog), 'Left');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke console admin' }));
    await waitFor(() => expect(updates()).toHaveTextContent('Grace Hopper isn’t a console admin.'));
  });

  it('Should disable the submit button while the revoke is in flight', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    const { promise, resolve: answer } = Promise.withResolvers<Response>();
    api.refuseNext('DELETE', `${ADMINS}/${GRACE.principalId}`, () => promise);
    renderAt('/admins');
    const dialog = await openRevoke('Grace Hopper');
    await userEvent.type(reasonBox(dialog), 'Left');
    const submit = within(dialog).getByRole('button', { name: 'Revoke console admin' });
    await userEvent.click(submit);
    await waitFor(() => expect(submit).toHaveAttribute('aria-disabled', 'true'));
    await userEvent.click(submit);
    expect(api.callsTo('DELETE', `${ADMINS}/${GRACE.principalId}`)).toHaveLength(1);
    answer(Response.json({ changed: false }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('the admin list’s refusals (R9, AE6)', () => {
  it('Should show a retryable "authorization unavailable" when the list answers 503, keeping the session', async () => {
    const api = fakeRolesApi({ admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('GET', ADMINS, () => nestError(503, 'Authorization is temporarily unavailable'));
    const { router } = renderAt('/admins');
    expect(
      (await screen.findAllByText('Authorization is temporarily unavailable. Try again in a moment.')).length,
    ).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await names()).toEqual(['Ada Lovelace']);
    expect(router.state.location.pathname).toBe('/admins');
    expect(api.consoleApi.callsTo('POST', '/api/auth/logout')).toEqual([]);
  });

  it('Should go to /not-authorized when the list answers 403 console-admin-required (AE6)', async () => {
    const api = fakeRolesApi({ admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('GET', ADMINS, consoleAdminRequired);
    const { router } = renderAt('/admins');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You don’t have access to SDG Console' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/not-authorized');
  });
});
