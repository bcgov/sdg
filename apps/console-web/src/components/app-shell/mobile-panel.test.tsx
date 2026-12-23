import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ADMIN } from '../../test-support/fake-console-api';
import { renderMobileShell } from '../../test-support/shell';
import { SIDEBAR_ID } from './sidebar';

type User = ReturnType<typeof userEvent.setup>;

async function openPanel(user: User, menuButton: HTMLElement) {
  await user.click(menuButton);
  return screen.findByRole('dialog', { name: 'Navigation' });
}

const panelClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

describe('the mobile panel (R13)', () => {
  it('shows no sidebar until "Open navigation" opens a Navigation dialog with the navs and the account button', async () => {
    const user = userEvent.setup();
    const { menuButton } = await renderMobileShell('/');
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    const panel = await openPanel(user, menuButton);
    expect(within(panel).getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(within(panel).getByRole('navigation', { name: 'Secondary' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: `Account menu for ${ADMIN.name}` })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Search' }).querySelector('kbd')).not.toBeNull();
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  });

  it('closes when Settings is chosen, and /settings shows (AE5)', async () => {
    const user = userEvent.setup();
    const { router, menuButton } = await renderMobileShell('/');
    const panel = await openPanel(user, menuButton);
    await user.click(within(panel).getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings');
    await panelClosed();
  });

  it('closes on Escape and returns focus to the menu button', async () => {
    const user = userEvent.setup();
    const { menuButton } = await renderMobileShell('/');
    await openPanel(user, menuButton);
    await user.keyboard('{Escape}');
    await panelClosed();
    await waitFor(() => expect(menuButton).toHaveFocus());
  });

  it('closes on a press outside it', async () => {
    const user = userEvent.setup();
    const { menuButton } = await renderMobileShell('/');
    const panel = await openPanel(user, menuButton);
    const overlay = panel.closest('.react-aria-ModalOverlay');
    if (!(overlay instanceof HTMLElement)) throw new Error('the panel has no overlay');
    await user.click(overlay);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation' })).not.toBeInTheDocument());
  });

  it('closes and opens a focused Search dialog, not aria-hidden, when Search is pressed inside it (KTD7)', async () => {
    const user = userEvent.setup();
    const { menuButton } = await renderMobileShell('/');
    const panel = await openPanel(user, menuButton);
    await user.click(within(panel).getByRole('button', { name: 'Search' }));
    const palette = await screen.findByRole('dialog', { name: 'Search' });
    expect(screen.queryByRole('dialog', { name: 'Navigation' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(palette).getByRole('searchbox')).toHaveFocus());
    expect(palette.closest('[aria-hidden="true"], [inert]')).toBeNull();
  });

  it('closes when the screen widens, and the icon rail shows in its place', async () => {
    const user = userEvent.setup();
    const { menuButton, viewport } = await renderMobileShell('/');
    await openPanel(user, menuButton);
    viewport.set('medium');
    await panelClosed();
    expect(document.getElementById(SIDEBAR_ID)).toHaveAttribute('data-state', 'collapsed');
    expect(menuButton).not.toBeInTheDocument();
  });
});
