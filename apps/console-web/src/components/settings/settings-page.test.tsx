import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi } from '../../test-support/fake-console-api';
import { renderAt } from '../../test-support/render';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Settings page', () => {
  it('lists Service Accounts, Feature Flags and Role History, each a link to its page with a description', async () => {
    fakeConsoleApi();
    renderAt('/settings');
    const main = await screen.findByRole('main');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    const items = within(main).getAllByRole('listitem');
    const links = items.map((item) => within(item).getByRole('link'));
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Service Accounts', '/settings/service-accounts'],
      ['Feature Flags', '/settings/feature-flags'],
      ['Role History', '/settings/role-history'],
    ]);
    expect(
      within(main)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(['Service Accounts', 'Feature Flags', 'Role History']);
    for (const item of items) expect(within(item).getByRole('article').querySelector('p')?.textContent).toBeTruthy();
  });

  it('goes to a page from its link, client-side, with Settings still current in the sidebar', async () => {
    fakeConsoleApi();
    const user = userEvent.setup();
    const { router } = renderAt('/settings');
    const main = await screen.findByRole('main');
    await user.click(await within(main).findByRole('link', { name: 'Role History' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Role history' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/role-history');
    const secondary = screen.getByRole('navigation', { name: 'Secondary' });
    expect(within(secondary).getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });
});
