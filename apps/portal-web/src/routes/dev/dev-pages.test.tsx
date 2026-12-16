import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../app';
import { DevPageLayout } from '../../components/dev/dev-page-layout';
import { DEV_PAGES, devPage } from '../../components/dev/dev-pages';
import { ServiceSearch } from '../../components/service-search';
import { createAppRouter } from '../../router';
import { Route as ServicesRoute } from '../services';

vi.mock('../../components/devtools', () => ({ Devtools: () => null }));

function renderAt(path: string) {
  const queryClient = new QueryClient();
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<App queryClient={queryClient} router={router} />);
  return router;
}

function renderSearch() {
  const rootRoute = createRootRoute({ component: () => <ServiceSearch /> });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const view = render(<RouterProvider router={router} />);
  return { router, view };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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
    expect(listed('Extended components')).toEqual(DEV_PAGES.filter((p) => p.kind === 'extended').map((p) => p.to));
    expect(listed('Custom components')).toEqual(DEV_PAGES.filter((p) => p.kind === 'custom').map((p) => p.to));
  });

  it.each(DEV_PAGES.map((page) => [page.to, page.title]))('renders %s with its title', async (path, title) => {
    renderAt(path);
    const main = await screen.findByRole('main');

    expect(await within(main).findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(within(main).getByRole('navigation', { name: 'On this page' })).toBeInTheDocument();
  });

  it('lists the pages alphabetically in the Dev pages menu, after the overview', async () => {
    const user = userEvent.setup();
    renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);

    const titles = DEV_PAGES.map((page) => page.title).toSorted((a, b) => a.localeCompare(b));
    expect(items).toEqual(['All dev pages', ...titles]);
  });

  it('moves between pages from the Dev pages menu', async () => {
    const user = userEvent.setup();
    const router = renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Card' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Card' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dev/card');
  });

  it('is not found outside vite dev', async () => {
    vi.stubEnv('DEV', false);
    renderAt('/dev/button');

    expect(await screen.findByText('Error 404 - Page not found')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Button' })).not.toBeInTheDocument();
  });

  it('renders DevPageLayout without description or sections', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <DevPageLayout title="Minimal">
          <p>Plain content</p>
        </DevPageLayout>
      ),
    });
    const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) });
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Minimal' })).toBeInTheDocument();
    expect(screen.getByText('Plain content')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'On this page' })).not.toBeInTheDocument();
  });

  it('throws when devPage cannot find an entry for a path', () => {
    const findSpy = vi.spyOn(DEV_PAGES, 'find').mockReturnValueOnce(undefined);
    expect(() => devPage('/dev/button')).toThrow('No DEV_PAGES entry for /dev/button');
    findSpy.mockRestore();
  });

  it('ignores non-dev menu keys in DevPagesMenu', async () => {
    const user = userEvent.setup();
    const router = renderAt('/dev/button');
    await screen.findByRole('heading', { level: 1, name: 'Button' });

    const someSpy = vi.spyOn(DEV_PAGES, 'some').mockReturnValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Dev pages' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Card' }));
    someSpy.mockRestore();

    expect(router.state.location.pathname).toBe('/dev/button');
  });

  it('clears the SearchField example on /dev/text-field when Clear search is pressed', async () => {
    const user = userEvent.setup();
    renderAt('/dev/text-field');
    const searchInput = await screen.findByRole('textbox', { name: 'Xsmall search' });
    expect(searchInput).toHaveValue('Fishing licence');

    const clearButtons = screen.getAllByRole('button', { name: 'Clear search' });
    await user.click(clearButtons[0]!);

    expect(searchInput).toHaveValue('');
    expect(screen.getAllByRole('button', { name: 'Clear search' })).toHaveLength(clearButtons.length - 1);
  });

  it('handles missing matchMedia, compact viewports, and SSR in ServiceSearch', async () => {
    // Without matchMedia: falls back to default placeholder and no-op subscribe/unsubscribe.
    vi.stubGlobal('matchMedia', undefined);
    const withoutMedia = renderSearch();
    expect(await screen.findByPlaceholderText('Search for services')).toBeInTheDocument();
    withoutMedia.view.unmount();

    // With matchMedia matching <= 320px: switches placeholder to "Search" and updates on change.
    let matches = true;
    let onChange: (() => void) | undefined;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return matches;
      },
      media: '(max-width: 320px)',
      onchange: null,
      addEventListener: (_event: string, listener: () => void) => {
        onChange = listener;
      },
      removeEventListener: vi.fn<() => void>(),
      addListener: vi.fn<() => void>(),
      removeListener: vi.fn<() => void>(),
      dispatchEvent: () => false,
    }));
    const withMedia = renderSearch();
    expect(await screen.findByPlaceholderText('Search')).toBeInTheDocument();
    act(() => {
      matches = false;
      onChange?.();
    });
    expect(screen.getByPlaceholderText('Search for services')).toBeInTheDocument();
    withMedia.view.unmount();

    // SSR: invokes getServerSnapshot (getServerCompactViewport) and renders the default placeholder.
    const ssrRoute = createRootRoute({ component: () => <ServiceSearch /> });
    const ssrRouter = createRouter({ routeTree: ssrRoute, history: createMemoryHistory({ initialEntries: ['/'] }) });
    await ssrRouter.load();
    const html = renderToString(<RouterProvider router={ssrRouter} />);
    expect(html).toContain('Search for services');
  });

  it('validates ServicesRoute search params across numeric, invalid, and out-of-range values', () => {
    const validateSearch = ServicesRoute.options.validateSearch;
    if (typeof validateSearch !== 'function') throw new TypeError('Expected validateSearch function');

    expect(validateSearch({ q: '  dog  ', page: 2 })).toEqual({ q: 'dog', page: 2 });
    expect(validateSearch({ q: '   ', page: 1 })).toEqual({ q: undefined, page: undefined });
    expect(validateSearch({ page: 1.5 })).toEqual({ q: undefined, page: undefined });
    expect(validateSearch({ page: 'abc' })).toEqual({ q: undefined, page: undefined });
    expect(validateSearch({ page: '1' })).toEqual({ q: undefined, page: undefined });
    expect(validateSearch({ page: '99999999999999999' })).toEqual({ q: undefined, page: undefined });
    expect(validateSearch({ page: '3' })).toEqual({ q: undefined, page: 3 });
  });
});
