import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi, nestError, serviceClient } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

const REMOVE = '/api/v1/console/service-clients/billing-1';

async function openDialog() {
  const remove = await screen.findByRole('button', { name: 'Remove' }, { timeout: 10000 });
  await userEvent.click(remove);
  const dialog = await screen.findByRole('alertdialog', { name: 'Remove billing-1?' });
  return { remove, dialog };
}

/** Said in place of the account's status once nothing has its client id. */
const notRegistered = () => screen.queryByText('Not registered');

describe('remove with confirmation (R16)', () => {
  it('asks for confirmation; Cancel leaves the account and returns focus to its Remove button', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt('/settings/service-accounts/billing-1');
    const { remove, dialog } = await openDialog();
    expect(dialog).toHaveTextContent('billing-1 display (billing-1) will no longer be able to call the gateway');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(notRegistered()).toBeNull();
    await waitFor(() => expect(remove).toHaveFocus());
    expect(api.callsTo('DELETE', REMOVE)).toEqual([]);
  });

  it('closes on Escape and keeps focus inside the dialog while open', async () => {
    fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt('/settings/service-accounts/billing-1');
    const { remove, dialog } = await openDialog();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // Tab and Shift+Tab past either end of the dialog wrap around inside it.
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(remove).toHaveFocus());
    expect(notRegistered()).toBeNull();
  });

  it('removes the account only after the API confirms, says so, and moves focus to the history', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt('/settings/service-accounts/billing-1');
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('status', { name: 'Registry updates' })).toHaveTextContent('Removed billing-1.');
    expect(notRegistered()).toBeInTheDocument();
    expect(api.callsTo('DELETE', REMOVE)).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('region', { name: 'History' })).toHaveFocus());
  });

  it('keeps the account and offers a retry when the removal gets a 503', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    api.refuseNext('DELETE', REMOVE, () => nestError(503, 'Service Unavailable'));
    renderAt('/settings/service-accounts/billing-1');
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The service is temporarily unavailable');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(notRegistered()).toBeNull();
    expect(screen.getByRole('status', { name: 'Registry updates' })).toHaveTextContent('');

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(notRegistered()).toBeInTheDocument());
    expect(api.callsTo('DELETE', REMOVE)).toHaveLength(2);
  });

  it('says another administrator already removed it (404) and refetches', async () => {
    const api = fakeConsoleApi({ clients: [serviceClient('billing-1')] });
    renderAt('/settings/service-accounts/billing-1');
    const { dialog } = await openDialog();
    api.clients = [];
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'billing-1 was already removed by another administrator',
    );
    await waitFor(() => expect(notRegistered()).toBeInTheDocument());
  });

  it('does not call onCancel when Modal reports onOpenChange(true) (line 27)', async () => {
    let capturedOnOpenChange: ((open: boolean) => void) | undefined;
    vi.resetModules();
    vi.doMock('@repo/design-system/components/modal', () => ({
      Modal: ({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (open: boolean) => void }) => {
        capturedOnOpenChange = onOpenChange;
        return <div>{children}</div>;
      },
    }));
    const { RemoveDialog } = await import('./remove-dialog');
    const onCancel = vi.fn<() => void>();
    render(
      <RemoveDialog
        client={serviceClient('billing-1')}
        isPending={false}
        onConfirm={vi.fn<() => void>()}
        onCancel={onCancel}
      />,
    );
    capturedOnOpenChange?.(true);
    expect(onCancel).not.toHaveBeenCalled();
    vi.doUnmock('@repo/design-system/components/modal');
    vi.resetModules();
  });
});
