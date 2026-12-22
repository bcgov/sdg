import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { fakeFeatureFlagsApi, flag, overrideFor, person } from '../../test-support/fake-feature-flags-api';
import { renderAt } from '../../test-support/render';

const HELLO = '/api/v1/console/feature-flags/hello_world';

async function openDialog() {
  const remove = await screen.findByRole('button', { name: 'Delete hello_world' }, { timeout: 15000 });
  await userEvent.click(remove);
  return {
    remove,
    dialog: await screen.findByRole('alertdialog', { name: 'Delete hello_world?' }, { timeout: 15000 }),
  };
}

function withOverrides() {
  const overrides = [overrideFor(person('Ada', 'resident'), true), overrideFor(person('Bob', 'resident'), false)];
  return fakeFeatureFlagsApi({ flags: [flag('hello_world', { overrides }), flag('other_flag')] });
}

describe('delete a flag from its page, with confirmation (R17, R19)', () => {
  it('names the key and its override count, and says the history is kept; Cancel deletes nothing', async () => {
    const api = withOverrides();
    renderAt('/settings/feature-flags/hello_world');
    const { remove, dialog } = await openDialog();
    expect(dialog).toHaveTextContent('hello_world and its 2 overrides will be deleted');
    expect(dialog).toHaveTextContent('Its history is kept.');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(remove).toHaveFocus());
    expect(api.callsTo('DELETE', HELLO)).toEqual([]);
  });

  it('deletes once core-api confirms, then goes back to the list, which says so and has no row for it', async () => {
    const api = withOverrides();
    const { router } = renderAt('/settings/feature-flags/hello_world');
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/feature-flags'));
    expect(await screen.findByRole('rowheader', { name: 'other_flag' })).toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'hello_world' })).toBeNull();
    expect(screen.getByRole('status', { name: 'Feature flag updates' })).toHaveTextContent('Deleted hello_world.');
    expect(api.callsTo('DELETE', HELLO)).toHaveLength(1);
    expect(api.find('hello_world')).toBeUndefined();
  });

  it('stays on the page and offers a retry when the delete gets a 503', async () => {
    const api = withOverrides();
    api.refuseNext('DELETE', HELLO, () => nestError(503, 'Service Unavailable'));
    const { router } = renderAt('/settings/feature-flags/hello_world');
    const { dialog } = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nothing was changed for hello_world');
    expect(router.state.location.pathname).toBe('/settings/feature-flags/hello_world');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/feature-flags'));
  });

  it('says another administrator already removed it (404) and shows its deleted view', async () => {
    const api = withOverrides();
    renderAt('/settings/feature-flags/hello_world');
    const { dialog } = await openDialog();
    api.flags = api.flags.filter(({ key }) => key !== 'hello_world');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'hello_world was already removed by another administrator',
    );
    expect(await screen.findByText('This flag was deleted. Its history is kept.')).toBeInTheDocument();
  });

  it('omits override count when there are none and closes on Escape without deleting (line 36)', async () => {
    const api = fakeFeatureFlagsApi({ flags: [flag('hello_world')] });
    renderAt('/settings/feature-flags/hello_world');
    const { dialog } = await openDialog();
    expect(dialog).toHaveTextContent('hello_world will be deleted');

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.callsTo('DELETE', HELLO)).toEqual([]);
  });

  it('does not call onCancel when Modal reports onOpenChange(true) (line 36)', async () => {
    let capturedOnOpenChange: ((open: boolean) => void) | undefined;
    vi.resetModules();
    vi.doMock('@repo/design-system/components/modal', () => ({
      Modal: ({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (open: boolean) => void }) => {
        capturedOnOpenChange = onOpenChange;
        return <div>{children}</div>;
      },
    }));
    const { DeleteDialog } = await import('./delete-dialog');
    const onCancel = vi.fn<() => void>();
    render(
      <DeleteDialog flag={flag('hello_world')} isPending={false} onConfirm={vi.fn<() => void>()} onCancel={onCancel} />,
    );
    capturedOnOpenChange?.(true);
    expect(onCancel).not.toHaveBeenCalled();
    vi.doUnmock('@repo/design-system/components/modal');
    vi.resetModules();
  });
});
