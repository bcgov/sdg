import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { fakeConsoleApi, nestError, serviceClient } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

const LIST = '/api/v1/console/service-clients';

async function openDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add service account' }));
  return screen.findByRole('dialog', { name: 'Add a service account' });
}

async function fillAndSubmit(clientId: string, displayName: string) {
  const dialog = within(await openDialog());
  const id = dialog.getByRole('textbox', { name: /Client ID/ });
  const name = dialog.getByRole('textbox', { name: /Display name/ });
  if (clientId) await userEvent.type(id, clientId);
  if (displayName) await userEvent.type(name, displayName);
  await userEvent.click(dialog.getByRole('button', { name: 'Add service account' }));
  return { id, name };
}

describe('add a service account (R16)', () => {
  it('adds the client once core-api registers it, closes the dialog and opens it empty again', async () => {
    const api = fakeConsoleApi();
    renderAt('/settings/service-accounts');
    await fillAndSubmit('reports-1234', 'Reports team');
    expect(await screen.findByRole('row', { name: 'reports-1234' })).toHaveTextContent('Reports teamEnabled');
    expect(screen.getByRole('status', { name: 'Registry updates' })).toHaveTextContent('Added reports-1234.');
    expect(api.callsTo('POST', LIST).map((call) => call.body)).toEqual([
      { clientId: 'reports-1234', displayName: 'Reports team' },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await openDialog()).getByRole('textbox', { name: /Client ID/ })).toHaveValue('');
  });

  it('shows an inline error for a 409, adds no row and keeps the input', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt('/settings/service-accounts');
    await screen.findByRole('row', { name: 'billing-1' });
    const { id, name } = await fillAndSubmit('billing-1', 'Billing again');

    expect(await screen.findByText('billing-1 is already registered')).toBeInTheDocument();
    expect(id).toHaveAttribute('aria-invalid', 'true');
    expect(id).toHaveAccessibleDescription(expect.stringContaining('billing-1 is already registered'));
    expect(id).toHaveValue('billing-1');
    expect(name).toHaveValue('Billing again');
    expect(api.clients).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
    expect(screen.getByRole('status', { name: 'Registry updates' })).toHaveTextContent('');
  });

  it("shows the server's 400 reason next to its field and keeps the input", async () => {
    const api = fakeConsoleApi();
    api.refuseNext('POST', LIST, () => nestError(400, ['clientId: Must be a Keycloak client id'], 'Bad Request'));
    renderAt('/settings/service-accounts');
    const { id } = await fillAndSubmit('bad/id', 'Bad');
    expect(await screen.findByText('Must be a Keycloak client id')).toBeInTheDocument();
    expect(id).toHaveAttribute('aria-invalid', 'true');
    expect(id).toHaveValue('bad/id');
    await userEvent.type(id, 'x');
    await waitFor(() => expect(screen.queryByText('Must be a Keycloak client id')).toBeNull());
  });

  it('shows a 400 reason that names no field above the button', async () => {
    const api = fakeConsoleApi();
    const reason = 'The portal and console clients cannot be registered as service accounts';
    api.refuseNext('POST', LIST, () => nestError(400, reason, 'Bad Request'));
    renderAt('/settings/service-accounts');
    await fillAndSubmit('sdg-console', 'Console');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('sdg-console was not added');
    expect(alert).toHaveTextContent(reason);
  });

  it('asks for both fields before calling console-api', async () => {
    const api = fakeConsoleApi();
    renderAt('/settings/service-accounts');
    await fillAndSubmit('', '');
    expect(await screen.findByText('Enter a client ID')).toBeInTheDocument();
    expect(screen.getByText('Enter a display name')).toBeInTheDocument();
    expect(api.callsTo('POST', LIST)).toEqual([]);
  });

  it('keeps the input and offers a retry on a 503', async () => {
    const api = fakeConsoleApi();
    api.refuseNext('POST', LIST, () => nestError(503, 'Service Unavailable'));
    renderAt('/settings/service-accounts');
    const { id } = await fillAndSubmit('reports-1234', 'Reports');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The service is temporarily unavailable');
    expect(id).toHaveValue('reports-1234');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('row', { name: 'reports-1234' })).toBeInTheDocument();
    expect(api.callsTo('POST', LIST)).toHaveLength(2);
  });
});
