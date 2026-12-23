import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../app';
import { DEV_PAGE_GROUPS, DEV_PAGES } from '../../components/dev/dev-pages';
import { createAppRouter } from '../../router';

vi.mock('../../components/devtools', () => ({ Devtools: () => null }));

function renderAt(path: string) {
  const queryClient = new QueryClient();
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<App queryClient={queryClient} router={router} />);
  return router;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('/dev pages', () => {
  it('lists every dev page on the index, grouped by kind', async () => {
    renderAt('/dev');
    const main = await screen.findByRole('main');

    expect(await within(main).findByRole('heading', { level: 1, name: 'Dev helpers' })).toBeInTheDocument();
    const listed = (group: string) =>
      within(within(main).getByRole('region', { name: group }))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));
    expect(listed('Foundations')).toEqual(DEV_PAGES.filter((p) => p.kind === 'foundation').map((p) => p.to));
    expect(listed('Extended components')).toEqual(DEV_PAGES.filter((p) => p.kind === 'extended').map((p) => p.to));
    expect(listed('Custom components')).toEqual(DEV_PAGES.filter((p) => p.kind === 'custom').map((p) => p.to));
    expect(listed('BCDS components')).toEqual(DEV_PAGES.filter((p) => p.kind === 'bcds').map((p) => p.to));
    expect(listed('Patterns')).toEqual(DEV_PAGES.filter((p) => p.kind === 'pattern').map((p) => p.to));
  });

  it.each(DEV_PAGES.map((page) => [page.to, page.title]))('renders %s with its title', async (path, title) => {
    renderAt(path);
    const main = await screen.findByRole('main');

    expect(await within(main).findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  it('groups the Dev pages menu as the index is, after the overview', async () => {
    const user = userEvent.setup();
    renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    const menu = await screen.findByRole('menu', { name: 'Dev pages' });
    const items = within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent);

    expect(items).toEqual(['All dev pages', ...DEV_PAGE_GROUPS.map((group) => group.title)]);
  });

  it("lists a group's pages alphabetically in its submenu", async () => {
    const user = userEvent.setup();
    renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Custom components' }));
    const submenu = await screen.findByRole('menu', { name: 'Custom components' });
    const items = within(submenu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent);

    const titles = DEV_PAGES.filter((page) => page.kind === 'custom')
      .map((page) => page.title)
      .toSorted((a, b) => a.localeCompare(b));
    expect(items).toEqual(titles);
  });

  it('moves between pages from the Dev pages menu', async () => {
    const user = userEvent.setup();
    const router = renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Custom components' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Card' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Card' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dev/card');
  });

  it('shows where a page sits in breadcrumbs that link back to the index and its group', async () => {
    renderAt('/dev/card');
    await screen.findByRole('heading', { level: 1, name: 'Card' });

    const links = within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Dev pages', '/dev'],
      ['Custom components', '/dev#custom'],
    ]);
  });

  it('has no breadcrumbs on the index', async () => {
    renderAt('/dev');
    await screen.findByRole('heading', { level: 1, name: 'Dev helpers' });

    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
  });

  it('is not found outside vite dev', async () => {
    vi.stubEnv('DEV', false);
    renderAt('/dev/button');

    expect(await screen.findByText('Error 404 - Page not found')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Button' })).not.toBeInTheDocument();
  });
});
