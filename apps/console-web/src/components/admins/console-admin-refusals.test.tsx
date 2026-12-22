import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ADMIN, consoleAdminRequired, nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const ADMINS = '/api/v1/console/admins';
const GRACE = person('Grace Hopper', 'console-user');
const GRACE_PATH = `${ADMINS}/${GRACE.principalId}`;
const GRANT = { button: 'Grant console admin', title: 'Grant console admin to Grace Hopper?' };
const REVOKE = { button: 'Revoke console admin', title: 'Revoke console admin from Grace Hopper?' };

const reasonBox = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: /Reason/ });

/** On `principalId`'s page, presses the panel's action, gives `reason` and submits; resolves to the dialog. */
async function attempt(principalId: string, { button, title }: typeof GRANT, reason = 'Joined') {
  const rendered = renderAt(`/people/${principalId}`);
  const panel = await screen.findByRole('region', { name: 'Console admin' });
  await userEvent.click(await within(panel).findByRole('button', { name: button }));
  const dialog = await screen.findByRole('dialog', { name: title });
  await userEvent.type(reasonBox(dialog), reason);
  await userEvent.click(within(dialog).getByRole('button', { name: button }));
  return { dialog, router: rendered.router };
}

/** Grants Grace, answering the PUT with `respond()`; the dialog's alert. */
async function grantAnswered(respond: () => Response) {
  const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] });
  api.refuseNext('PUT', GRACE_PATH, respond);
  const { dialog, router } = await attempt(GRACE.principalId, GRANT);
  return { api, dialog, router, alert: await within(dialog).findByRole('alert') };
}

describe('refused revokes, shown in place (R8, AE4)', () => {
  it('Should refuse revoking yourself with "not authorized", staying on the page', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    const { dialog, router } = await attempt(ADMIN.id, {
      button: REVOKE.button,
      title: `Revoke console admin from ${ADMIN.name}?`,
    });
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Not authorized');
    expect(alert).toHaveTextContent('You can’t revoke your own console admin.');
    expect(router.state.location.pathname).toBe(`/people/${ADMIN.id}`);
    expect(api.events).toEqual([]);
  });

  it('Should say the last admin can’t be revoked (403 last-admin)', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)] });
    api.refuseNext('DELETE', GRACE_PATH, () => nestError(403, 'Last', 'Forbidden', 'last-admin'));
    const { dialog } = await attempt(GRACE.principalId, REVOKE, 'Left');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The last console admin can’t be revoked.');
  });
});

describe('refused grants, shown in place (R9, KTD10)', () => {
  it('Should keep the dialog and the reason on a 409 change-in-progress, and retry with the same reason', async () => {
    const { api, dialog, alert } = await grantAnswered(() => nestError(409, 'busy', 'Conflict', 'change-in-progress'));
    expect(alert).toHaveTextContent('Another change to console admins is in progress');
    expect(reasonBox(dialog)).toHaveValue('Joined');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Console admin updates' })).toHaveTextContent(
        'Granted console admin to Grace Hopper.',
      ),
    );
    expect(api.callsTo('PUT', GRACE_PATH).map((call) => call.body)).toEqual([
      { reason: 'Joined' },
      { reason: 'Joined' },
    ]);
  });

  it('Should say a person who never signed in to the console can’t be granted (409 not-console-principal)', async () => {
    const { alert } = await grantAnswered(() => nestError(409, 'No', 'Conflict', 'not-console-principal'));
    expect(alert).toHaveTextContent('Grace Hopper hasn’t signed in to SDG Console');
  });

  it('Should show a retryable "may not have been made" on a 503, keeping the session (R9)', async () => {
    const { api, alert, router } = await grantAnswered(() =>
      nestError(503, 'Authorization is temporarily unavailable', 'Service Unavailable'),
    );
    expect(alert).toHaveTextContent('Authorization is temporarily unavailable');
    expect(alert).toHaveTextContent('The change may not have been made. Check the role history before trying again.');
    expect(alert).not.toHaveTextContent('Nothing was changed');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/people/${GRACE.principalId}`);
    expect(api.consoleApi.signedIn).toBe(true);
  });

  it('Should say nothing changed when OpenFGA refused the change (500 role-change-failed)', async () => {
    const { alert } = await grantAnswered(() =>
      nestError(500, 'Refused', 'Internal Server Error', 'role-change-failed'),
    );
    expect(alert).toHaveTextContent('The change was refused');
    expect(alert).toHaveTextContent('Nothing was changed.');
  });

  it('Should promise nothing and offer a reload on an unexplained 500', async () => {
    const { alert } = await grantAnswered(() => nestError(500, 'Internal server error'));
    expect(alert).toHaveTextContent('Something went wrong');
    expect(within(alert).getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('Should say not authorized for a 403 with no reason it knows', async () => {
    const { alert } = await grantAnswered(() => nestError(403, 'Nope', 'Forbidden', 'something-new'));
    expect(alert).toHaveTextContent('You aren’t authorized to make this change.');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('Should say the person wasn’t found on a 404', async () => {
    const { alert } = await grantAnswered(() => nestError(404, 'No such person', 'Not Found'));
    expect(alert).toHaveTextContent('Grace Hopper wasn’t found');
  });

  it('Should show the server’s message on a 400', async () => {
    const { alert } = await grantAnswered(() => nestError(400, ['reason: Too long'], 'Bad Request'));
    expect(alert).toHaveTextContent('reason: Too long');
  });

  it('Should drop the refusal when the dialog is cancelled and opened again', async () => {
    const { dialog } = await grantAnswered(() => nestError(409, 'busy', 'Conflict', 'change-in-progress'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const panel = screen.getByRole('region', { name: 'Console admin' });
    await userEvent.click(within(panel).getByRole('button', { name: GRANT.button }));
    expect(within(await screen.findByRole('dialog', { name: GRANT.title })).queryByRole('alert')).toBeNull();
  });

  it('Should go to /not-authorized on a 403 console-admin-required (AE6)', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(SIGNED_IN)] }).refuseNext('PUT', GRACE_PATH, consoleAdminRequired);
    const { router } = await attempt(GRACE.principalId, GRANT);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You don’t have access to SDG Console' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/not-authorized');
  });
});
