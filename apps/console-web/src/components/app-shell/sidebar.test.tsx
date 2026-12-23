import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubViewport } from '../../test-support/match-media';
import { renderShell, tabTo } from '../../test-support/shell';

afterEach(() => {
  vi.restoreAllMocks();
});

const linkNames = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);

const precedes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the sidebar (R6, R7, R9, R10)', () => {
  it('shows the workspace switcher, Search, the Main nav and the Secondary nav, in that order', async () => {
    const { sidebar } = await renderShell('/');
    const switcher = await within(sidebar).findByRole('button', { name: /^Switch workspace/ });
    const search = within(sidebar).getByRole('button', { name: 'Search' });
    const mainNav = within(sidebar).getByRole('navigation', { name: 'Main' });
    const secondaryNav = within(sidebar).getByRole('navigation', { name: 'Secondary' });

    expect(linkNames(mainNav)).toEqual(['Dashboard', 'Users', 'Workspaces', 'Organizations', 'Settings']);
    expect(within(mainNav).getByRole('link', { name: 'Users' })).toHaveAttribute('href', '/users');
    expect(within(mainNav).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(linkNames(secondaryNav)).toEqual(['Get help']);
    expect(precedes(switcher, search) && precedes(search, mainNav) && precedes(mainNav, secondaryNav)).toBe(true);
  });

  it('marks the current page: on /users, Users and not Dashboard', async () => {
    const { sidebar } = await renderShell('/users');
    expect(await within(sidebar).findByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it.each(['/settings/feature-flags', '/settings/feature-flags/hello_world', '/settings/role-history'])(
    'marks Settings as the current page on %s, a page under it',
    async (path) => {
      const { sidebar } = await renderShell(path);
      expect(await within(sidebar).findByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
      expect(within(sidebar).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
      expect(within(sidebar).queryByRole('link', { name: 'Feature Flags' })).not.toBeInTheDocument();
    },
  );

  it('navigates client-side: the route changes and the same shell stays mounted', async () => {
    const user = userEvent.setup();
    const { router, sidebar } = await renderShell('/');
    await user.click(await within(sidebar).findByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings');
    expect(sidebar).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });

  it('moves focus to main#main-content from the skip link', async () => {
    const user = userEvent.setup();
    await renderShell('/');
    await user.click(screen.getByRole('link', { name: 'Skip to main content' }));
    expect(screen.getByRole('main')).toHaveFocus();
  });
});

describe('the icon rail (R12, AE4)', () => {
  it('shows on a medium screen, keeps link names, and shows a tooltip on focus only while it is the rail', async () => {
    const viewport = stubViewport('medium');
    const user = userEvent.setup();
    const { sidebar } = await renderShell('/');
    const link = await within(sidebar).findByRole('link', { name: 'Users' });
    expect(sidebar).toHaveAttribute('data-state', 'collapsed');
    expect(screen.queryByRole('button', { name: /sidebar$|^Open navigation$/ })).not.toBeInTheDocument();
    await tabTo(user, link);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Users');

    viewport.set('wide');
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    await user.tab();
    await tabTo(user, link);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('keeps the Search name, drops its shortcut hint, and labels it with a tooltip', async () => {
    stubViewport('medium');
    const user = userEvent.setup();
    const { sidebar } = await renderShell('/');
    const search = within(sidebar).getByRole('button', { name: 'Search' });
    expect(search.querySelector('kbd')).toBeNull();
    await tabTo(user, search);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Search');
  });

  it('shows ⌘K as the search shortcut hint on Apple platforms (line 15)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    vi.resetModules();
    const { renderShell: renderFreshShell } = await import('../../test-support/shell');
    const { sidebar } = await renderFreshShell('/');
    expect(within(sidebar).getByRole('button', { name: 'Search' }).querySelector('kbd')).toHaveTextContent('⌘K');
    vi.resetModules();
  });
});
