import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const ADMINS = '/api/v1/console/admins';
const GRACE = person('Grace Hopper', 'console-user');
const ALAN = person('Alan Turing', 'console-user');
const GRANT_TO_GRACE = 'Grant console admin to Grace Hopper';

async function adminsGrid() {
  const grid = await screen.findByRole('grid', { name: 'Console admins' });
  await waitFor(() => expect(grid.closest('[aria-busy="true"]')).toBeNull());
  return grid;
}
const names = async () =>
  within(await adminsGrid())
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);

async function openGrant() {
  await userEvent.click(await screen.findByRole('button', { name: 'Grant console admin' }));
  return screen.findByRole('dialog', { name: 'Grant console admin' });
}

async function choose(dialog: HTMLElement, typed: string, who: string) {
  await userEvent.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), typed);
  await userEvent.click(await within(dialog).findByRole('button', { name: new RegExp(`^${who}`) }));
}

const revokeGrace = () =>
  userEvent.click(screen.getByRole('button', { name: 'Revoke console admin from Grace Hopper' }));

/** Grants Grace with a reason and answers the PUT with `respond()`; resolves to the dialog. */
async function grantGraceAnswered(respond: () => Response) {
  const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
  api.refuseNext('PUT', `${ADMINS}/${GRACE.principalId}`, respond);
  renderAt('/admins');
  const dialog = await openGrant();
  await choose(dialog, 'grace', 'Grace Hopper');
  await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Joined');
  await userEvent.click(within(dialog).getByRole('button', { name: GRANT_TO_GRACE }));
  return { api, dialog };
}

describe('the grant dialog’s choices', () => {
  it('Should start again from the search after being cancelled with someone chosen', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    renderAt('/admins');
    const dialog = await openGrant();
    await choose(dialog, 'grace', 'Grace Hopper');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const reopened = await openGrant();
    expect(within(reopened).getByRole('searchbox', { name: /Find a person/ })).toBeInTheDocument();
    expect(within(reopened).queryByRole('button', { name: GRANT_TO_GRACE })).toBeNull();
    expect(api.callsTo('PUT', `${ADMINS}/${GRACE.principalId}`)).toEqual([]);
  });

  it('Should close from the search with Cancel, changing nothing', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
    renderAt('/admins');
    const dialog = await openGrant();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await names()).toEqual(['Ada Lovelace']);
    expect(api.calls.filter((call) => call.method === 'PUT')).toEqual([]);
  });

  it('Should drop a refusal and go back to the search with "Choose someone else", then grant another', async () => {
    const { api, dialog } = await grantGraceAnswered(() => nestError(409, 'busy', 'Conflict', 'change-in-progress'));
    api.people = [...api.people, ALAN];
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Another change to console admins');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Choose someone else' }));
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await choose(dialog, 'alan', 'Alan Turing');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'On call');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Grant console admin to Alan Turing' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await names()).toEqual(['Ada Lovelace', 'Alan Turing']);
  });
});

describe('the grant dialog’s other refusals', () => {
  it('Should say not authorized for a 403 with no reason it knows', async () => {
    const { dialog } = await grantGraceAnswered(() => nestError(403, 'Nope', 'Forbidden', 'something-new'));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Not authorized');
    expect(alert).toHaveTextContent('You aren’t authorized to make this change.');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('Should say the person wasn’t found on a 404', async () => {
    const { dialog } = await grantGraceAnswered(() => nestError(404, 'No such person', 'Not Found'));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Grace Hopper wasn’t found');
    expect(alert).toHaveTextContent('They may have been removed.');
  });

  it('Should promise nothing and offer a reload on an unexplained 500', async () => {
    const { dialog } = await grantGraceAnswered(() => nestError(500, 'Internal server error'));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).toHaveTextContent('The change may not have been made.');
    expect(within(alert).getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('Should show the server’s message on a 400', async () => {
    const { dialog } = await grantGraceAnswered(() => nestError(400, ['reason: Too long'], 'Bad Request'));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Grace Hopper could not be changed');
    expect(alert).toHaveTextContent('reason: Too long');
    expect(screen.getByRole('dialog', { name: 'Grant console admin' })).toBeInTheDocument();
  });
});

describe('the revoke dialog', () => {
  it('Should close with Cancel without revoking, and open again without the last refusal', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    const path = `${ADMINS}/${GRACE.principalId}`;
    api.refuseNext('DELETE', path, () => nestError(409, 'busy', 'Conflict', 'change-in-progress'));
    renderAt('/admins');
    await adminsGrid();
    await revokeGrace();
    const dialog = await screen.findByRole('dialog', { name: 'Revoke console admin from Grace Hopper?' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Left');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke console admin' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Another change to console admins');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await revokeGrace();
    const reopened = await screen.findByRole('dialog', { name: 'Revoke console admin from Grace Hopper?' });
    expect(within(reopened).queryByRole('alert')).toBeNull();
    expect(api.callsTo('DELETE', path)).toHaveLength(1);
    expect(api.admins.map((admin) => admin.displayName)).toEqual(['Grace Hopper', 'Ada Lovelace']);
  });
});

describe('the admin list’s search', () => {
  it('Should search through the URL and ask core-api for the matching admins', async () => {
    const api = fakeRolesApi({ people: [GRACE, ALAN], admins: [adminOf(GRACE), adminOf(ALAN), adminOf(SIGNED_IN)] });
    const { router } = renderAt('/admins');
    expect(await names()).toEqual(['Ada Lovelace', 'Alan Turing', 'Grace Hopper']);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'grace');

    await waitFor(async () => expect(await names()).toEqual(['Grace Hopper']));
    expect(router.state.location.href).toContain('grace');
    expect(api.callsTo('GET', ADMINS).at(-1)?.path).toContain('q=grace');
  });
});
