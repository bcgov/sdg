import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const ADMINS = '/api/v1/console/admins';
const GRACE = person('Grace Hopper', 'console-user');
const RITA = person('Rita Resident', 'resident');
const GRACE_PATH = `${ADMINS}/${GRACE.principalId}`;

const panel = () => screen.getByRole('region', { name: 'Console admin' });
const updates = () => screen.getByRole('status', { name: 'Console admin updates' });
const reasonBox = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: /Reason/ });

async function openPerson(principalId: string) {
  renderAt(`/people/${principalId}`);
  await screen.findByRole('region', { name: 'Console admin' });
}

/** Presses the panel's action and answers the dialog named `title` with `reason`. */
async function change(button: string, title: string, reason: string) {
  await userEvent.click(within(panel()).getByRole('button', { name: button }));
  const dialog = await screen.findByRole('dialog', { name: title });
  await userEvent.type(reasonBox(dialog), reason);
  await userEvent.click(within(dialog).getByRole('button', { name: button }));
  return dialog;
}

async function historyActions() {
  const table = await screen.findByRole('grid', { name: 'Role changes for Grace Hopper, newest first' });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelectorAll('td')[3]?.textContent);
}

describe('granting console admin on a person’s page (R7)', () => {
  it('Should grant with a reason, then refresh their roles, status and history', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    await openPerson(GRACE.principalId);
    expect(panel()).toHaveTextContent('Grace Hopper isn’t a console admin.');
    expect(within(screen.getByRole('region', { name: 'Roles' })).getByText('No roles.')).toBeInTheDocument();

    await change('Grant console admin', 'Grant console admin to Grace Hopper?', '  Joined the platform team ');

    await waitFor(() => expect(updates()).toHaveTextContent('Granted console admin to Grace Hopper.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(panel()).toHaveTextContent('Grace Hopper is a console admin.'));
    expect(within(panel()).getByRole('button', { name: 'Revoke console admin' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Roles' })).getByRole('listitem')).toHaveTextContent(
      'Console admin',
    );
    await waitFor(async () => expect(await historyActions()).toEqual(['Granted']));
    expect(api.callsTo('PUT', GRACE_PATH)[0]?.body).toEqual({ reason: 'Joined the platform team' });
  });

  it('Should refuse a blank reason before sending anything', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    await openPerson(GRACE.principalId);
    const dialog = await change('Grant console admin', 'Grant console admin to Grace Hopper?', '   ');
    expect(await within(dialog).findByText('Enter a reason for the access review.')).toBeInTheDocument();
    expect(reasonBox(dialog)).toHaveAttribute('aria-invalid', 'true');
    expect(api.callsTo('PUT', GRACE_PATH)).toEqual([]);
  });

  it('Should say "already a console admin", not success, when the grant changes nothing (R15)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    api.refuseNext('PUT', GRACE_PATH, () => Response.json({ changed: false }));
    await openPerson(GRACE.principalId);
    await change('Grant console admin', 'Grant console admin to Grace Hopper?', 'Covering on-call');
    await waitFor(() => expect(updates()).toHaveTextContent('Grace Hopper is already a console admin.'));
    expect(updates()).not.toHaveTextContent('Granted');
  });

  it('Should offer no grant to a person who has only signed in to the portal', async () => {
    fakeRolesApi({ people: [RITA], admins: [adminOf(SIGNED_IN)] });
    await openPerson(RITA.principalId);
    expect(panel()).toHaveTextContent('Rita Resident hasn’t signed in to SDG Console');
    expect(within(panel()).queryByRole('button')).toBeNull();
  });

  it('Should offer no change while their roles are unavailable', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)], rolesUnavailable: true });
    await openPerson(GRACE.principalId);
    expect(panel()).toHaveTextContent('Console admin can’t be changed while authorization is unavailable.');
    expect(within(panel()).queryByRole('button')).toBeNull();
  });
});

describe('revoking console admin on a person’s page (R8)', () => {
  it('Should revoke with a reason, then refresh their roles, status and history', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    await openPerson(GRACE.principalId);
    expect(panel()).toHaveTextContent('Grace Hopper is a console admin.');

    await change('Revoke console admin', 'Revoke console admin from Grace Hopper?', 'Left the team');

    await waitFor(() => expect(updates()).toHaveTextContent('Revoked console admin from Grace Hopper.'));
    await waitFor(() => expect(panel()).toHaveTextContent('Grace Hopper isn’t a console admin.'));
    expect(within(panel()).getByRole('button', { name: 'Grant console admin' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Roles' })).getByText('No roles.')).toBeInTheDocument();
    await waitFor(async () => expect(await historyActions()).toEqual(['Revoked']));
    expect(api.callsTo('DELETE', GRACE_PATH)[0]?.body).toEqual({ reason: 'Left the team' });
  });

  it('Should say the person isn’t an admin when the revoke changes nothing (R15)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    api.refuseNext('DELETE', GRACE_PATH, () => Response.json({ changed: false }));
    await openPerson(GRACE.principalId);
    await change('Revoke console admin', 'Revoke console admin from Grace Hopper?', 'Left');
    await waitFor(() => expect(updates()).toHaveTextContent('Grace Hopper isn’t a console admin.'));
  });

  it('Should disable the submit button while the revoke is in flight', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    const { promise, resolve: answer } = Promise.withResolvers<Response>();
    api.refuseNext('DELETE', GRACE_PATH, () => promise);
    await openPerson(GRACE.principalId);
    const dialog = await change('Revoke console admin', 'Revoke console admin from Grace Hopper?', 'Left');
    const submit = within(dialog).getByRole('button', { name: 'Revoke console admin' });
    await waitFor(() => expect(submit).toHaveAttribute('aria-disabled', 'true'));
    await userEvent.click(submit);
    expect(api.callsTo('DELETE', GRACE_PATH)).toHaveLength(1);
    answer(Response.json({ changed: false }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Should close with Cancel without revoking', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    await openPerson(GRACE.principalId);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Revoke console admin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke console admin from Grace Hopper?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.callsTo('DELETE', GRACE_PATH)).toEqual([]);
    expect(panel()).toHaveTextContent('Grace Hopper is a console admin.');
  });
});
