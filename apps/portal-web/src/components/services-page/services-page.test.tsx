import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SERVICES } from '../../api/services';
import { App } from '../../app';
import type { CurrentUser } from '../../auth/api';
import { currentUserQueryKey } from '../../auth/use-current-user';
import { createAppRouter } from '../../router';
import { AllServicesResults } from './results';

vi.mock('../devtools', () => ({ Devtools: () => null }));

/**
 * A controllable `(min-width: 1025px)` media query: starts narrow, and `growToWide()` resizes past the breakpoint
 * (firing `change` as a browser would).
 */
function stubViewport() {
  const wide = Object.assign(new EventTarget(), {
    matches: false,
    media: '(min-width: 1025px)',
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
  });
  vi.stubGlobal('matchMedia', (media: string) =>
    media === wide.media ? wide : Object.assign(new EventTarget(), { matches: true, media }),
  );
  return {
    growToWide: () =>
      act(() => {
        wide.matches = true;
        wide.dispatchEvent(Object.assign(new Event('change'), { matches: true, media: wide.media }));
      }),
  };
}

const RESIDENT: CurrentUser = { id: 'p-1', name: 'Ada Lovelace', email: null };

/**
 * Signed out unless a `user` is given, which is seeded into the session cache as if portal-api had answered; the
 * session's keep-alive then answers too, or its 401 would sign the user out.
 */
async function renderServices(path = '/services', user: CurrentUser | null = null) {
  if (user) {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ idleExpiresAt: Date.now() + 1_800_000 }))),
    );
  }
  const queryClient = new QueryClient();
  queryClient.setQueryData(currentUserQueryKey, user);
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<App queryClient={queryClient} router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Services' });
  return router;
}

describe('services page', () => {
  it('has the Services heading, its description and the services search', async () => {
    await renderServices();
    const main = screen.getByRole('main');
    expect(
      within(main).getByText('Find online application forms, service websites and government apps.'),
    ).toBeInTheDocument();
    const search = main.querySelector<HTMLElement>('search')!;
    expect(within(search).getByRole('textbox', { name: 'Search for services' })).toHaveValue('');
    expect(within(search).getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'submit');
  });

  it('shows the query it arrived with in the search field', async () => {
    await renderServices('/services?q=fishing');
    expect(screen.getByRole('textbox', { name: 'Search for services' })).toHaveValue('fishing');
  });

  it('searches again from the field, like the home page, and syncs when the URL query changes externally', async () => {
    const router = await renderServices('/services?q=fishing');
    const field = screen.getByRole('textbox', { name: 'Search for services' });
    await userEvent.clear(field);
    await userEvent.type(field, ' parks {Enter}');
    expect(router.state.location.searchStr).toBe('?q=parks');
    expect(field).toHaveValue('parks');

    await act(async () => {
      await router.navigate({ to: '/services', search: {} });
    });
    expect(field).toHaveValue('');
  });

  it('has a Search tools sidebar with a Type filter set to All', async () => {
    await renderServices();
    const tools = screen.getByRole('complementary', { name: 'Search tools' });
    expect(within(tools).getByRole('heading', { level: 2, name: 'Search tools' })).toBeInTheDocument();
    const type = within(tools).getByRole('radiogroup', { name: 'Type' });
    expect(
      within(type)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent),
    ).toEqual(['All', 'Service', 'Platform']);
    expect(within(type).getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('collapses the sidebar to a rail with Show sidebar, and opens it again', async () => {
    await renderServices();
    const cards = screen.getByTestId('service-cards');
    expect(cards.className).not.toMatch(/cardsWide/);
    await userEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    // Three cards a row while the sidebar is closed (wide screens only; see services-page.module.css).
    expect(cards.className).toMatch(/cardsWide/);
    const rail = screen.getByRole('complementary', { name: 'Search tools' });
    expect(within(rail).queryByRole('radiogroup')).toBeNull();
    await userEvent.click(within(rail).getByRole('button', { name: 'Show sidebar' }));
    expect(screen.getByRole('radiogroup', { name: 'Type' })).toBeInTheDocument();
    expect(cards.className).not.toMatch(/cardsWide/);
  });

  it('lets a visitor pick a type without changing the results (presentational for now)', async () => {
    await renderServices();
    await userEvent.click(screen.getByRole('radio', { name: 'Service' }));
    expect(screen.getByRole('radio', { name: 'Service' })).toBeChecked();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(10);
  });

  it('puts the Search tools icon button right after the Search button', async () => {
    await renderServices();
    const form = screen.getByRole('button', { name: 'Search' }).closest('form');
    if (!form) throw new Error('the Search button is not in a form');
    const buttons = within(form).getAllByRole('button');
    expect(buttons.map((button) => button.textContent || button.getAttribute('aria-label'))).toEqual([
      'Search',
      'Search tools',
    ]);
  });

  it('names the Search tools icon button in a tooltip on hover', async () => {
    await renderServices();
    await userEvent.hover(screen.getByRole('button', { name: 'Search tools' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Search tools');
  });

  it('opens Search tools as a dialog that shares the sidebar’s choice, and Show results closes it', async () => {
    await renderServices();
    await userEvent.click(screen.getByRole('radio', { name: 'Platform' }));
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    const sheet = await screen.findByRole('dialog', { name: 'Search tools' });
    expect(within(sheet).getByRole('radio', { name: 'Platform' })).toBeChecked();

    await userEvent.click(within(sheet).getByRole('radio', { name: 'Service' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Show results' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('radio', { name: 'Service' })).toBeChecked();
  });

  it('closes the sheet when the dimmed area around it is clicked', async () => {
    await renderServices();
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    const sheet = await screen.findByRole('dialog', { name: 'Search tools' });
    // The dimmed backdrop is react-aria's overlay around the sheet, outside the modal box.
    const backdrop = sheet.closest('.react-aria-ModalOverlay');
    if (!backdrop) throw new Error('the sheet has no modal overlay');
    await userEvent.click(backdrop);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('resets the type to All from Clear all, and closes from the close button', async () => {
    await renderServices();
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    const sheet = await screen.findByRole('dialog', { name: 'Search tools' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Service' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Clear all' }));
    expect(within(sheet).getByRole('radio', { name: 'All' })).toBeChecked();

    await userEvent.click(within(sheet).getByRole('button', { name: 'Close search tools' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes the dialog on Escape', async () => {
    await renderServices();
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    await screen.findByRole('dialog', { name: 'Search tools' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('swaps an open sheet for the expanded sidebar when the screen grows to the wide layout', async () => {
    const viewport = stubViewport();
    await renderServices();
    // Collapsed on wide screens earlier; the sheet is then opened at a narrower width.
    await userEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    const sheet = await screen.findByRole('dialog', { name: 'Search tools' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Platform' }));

    viewport.growToWide();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const sidebar = screen.getByRole('complementary', { name: 'Search tools' });
    expect(within(sidebar).getByRole('radio', { name: 'Platform' })).toBeChecked();
  });

  it('leaves the sidebar as it was when the screen grows to the wide layout with the sheet closed', async () => {
    const viewport = stubViewport();
    await renderServices();
    await userEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    // A filter changed in the sheet, which is then closed, still holds in the sidebar.
    await userEvent.click(screen.getByRole('button', { name: 'Search tools' }));
    const sheet = await screen.findByRole('dialog', { name: 'Search tools' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Service' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Show results' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    viewport.growToWide();

    const rail = screen.getByRole('complementary', { name: 'Search tools' });
    expect(within(rail).getByRole('button', { name: 'Show sidebar' })).toBeInTheDocument();
    await userEvent.click(within(rail).getByRole('button', { name: 'Show sidebar' }));
    expect(screen.getByRole('radio', { name: 'Service' })).toBeChecked();
  });

  it('shows ten service cards as h2s on page 1', async () => {
    await renderServices();
    const cards = screen.getByTestId('service-cards');
    const articles = within(cards).getAllByRole('article');
    expect(articles).toHaveLength(10);
    expect(articles.map((article) => within(article).getByRole('heading', { level: 2 }).textContent)).toEqual(
      SERVICES.slice(0, 10).map((service) => service.name),
    );
  });

  it('pages through all 28 services at 10 per page and syncs ?page= in the URL', async () => {
    const router = await renderServices();
    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(within(pagination).getByRole('button', { name: 'Next page' })).toBeEnabled();
    expect(within(pagination).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(within(pagination).getByRole('button', { name: 'Page 2' })).not.toHaveAttribute('aria-current');
    expect(pagination).toHaveTextContent('Showing results 1 - 10 of 28 services');

    await userEvent.click(within(pagination).getByRole('button', { name: 'Page 2' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 11 - 20 of 28 services',
    );
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(10);

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=3'));
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 21 - 28 of 28 services',
    );
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(8);

    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe(''));
  });

  it('clamps out-of-range page numbers and resets page on a new search', async () => {
    const router = await renderServices('/services?page=99');
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 21 - 28 of 28 services',
    );
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));

    const field = screen.getByRole('textbox', { name: 'Search for services' });
    await userEvent.type(field, 'health{Enter}');
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=health'));
  });

  it('preserves an active search query across pagination transitions', async () => {
    const router = await renderServices('/services?q=service');
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 1 - 10 of 12 services',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=service&page=2'));
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 11 - 12 of 12 services',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=service'));
  });

  it('filters by name and description case-insensitively and uses singular wording for one result', async () => {
    await renderServices('/services?q=immunizations');
    const articles = within(screen.getByTestId('service-cards')).getAllByRole('article');
    expect(articles).toHaveLength(1);
    expect(within(articles[0]!).getByRole('heading', { level: 2 })).toHaveTextContent('Health Gateway');
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 1 - 1 of 1 service',
    );
  });

  it('shows the No Results view with no pagination when a search has no matches, and Clear resets to all services while keeping focus', async () => {
    const router = await renderServices('/services?q=zzznomatch');
    expect(screen.getByRole('heading', { level: 2, name: 'No Results' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "We couldn't find any services which match your search term. Modify your search term and try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();

    const field = screen.getByRole('textbox', { name: 'Search for services' });
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe(''));
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(10);
  });

  it('ends with the Still can’t find what you’re looking for? panel and its contact link', async () => {
    await renderServices();
    const panel = screen.getByRole('region', { name: 'Still can’t find what you’re looking for?' });
    expect(panel).toHaveTextContent('We can help in over 220 languages and through other accessible options.');
    const link = within(panel).getByRole('link', { name: 'Find ways to contact us (opens in a new tab)' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('navigation', { name: 'Pagination' }).compareDocumentPosition(panel)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('has no tabs for a signed-out visitor', async () => {
    await renderServices();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(10);
  });

  it('gives a signed-in resident All Services and Bookmarks tabs, on All Services', async () => {
    await renderServices('/services', RESIDENT);
    const tabs = await screen.findByRole('tablist', { name: 'Services' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['All Services', 'Bookmarks']);
    expect(within(tabs).getByRole('tab', { name: 'All Services' })).toHaveAttribute('aria-selected', 'true');
    // The tabs sit between the header and the cards.
    const header = screen.getByRole('heading', { level: 1, name: 'Services' }).closest('header')!;
    expect(header.compareDocumentPosition(tabs)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const panel = screen.getByRole('tabpanel', { name: 'All Services' });
    expect(within(panel).getByTestId('service-cards').children).toHaveLength(10);
    expect(within(panel).getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 1 - 10 of 28 services',
    );
  });

  it('goes to /services/bookmarks from the Bookmarks tab and back to /services from All Services', async () => {
    const router = await renderServices('/services', RESIDENT);
    await userEvent.click(await screen.findByRole('tab', { name: 'Bookmarks' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/services/bookmarks'));
    expect(screen.getByRole('tab', { name: 'Bookmarks' })).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(screen.getByRole('tab', { name: 'All Services' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/services'));
    expect(screen.getByRole('tab', { name: 'All Services' })).toHaveAttribute('aria-selected', 'true');
  });

  it('sends a signed-out visitor to /services/bookmarks to log in, back to the bookmarks', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(currentUserQueryKey, null);
    const router = createAppRouter({
      queryClient,
      history: createMemoryHistory({ initialEntries: ['/services/bookmarks'] }),
    });
    // jsdom can't leave the page: record the guard's full-page login redirect instead of performing it.
    const documentNavigations: string[] = [];
    const original = router.navigate.bind(router);
    vi.spyOn(router, 'navigate').mockImplementation(async (options) => {
      if (options.reloadDocument && options.href) {
        documentNavigations.push(options.href);
        return;
      }
      return original(options);
    });
    render(<App queryClient={queryClient} router={router} />);
    await waitFor(() => expect(documentNavigations).toEqual(['/api/auth/login?returnTo=%2Fservices%2Fbookmarks']));
  });

  it('shows three placeholder bookmarks on one page at /services/bookmarks', async () => {
    await renderServices('/services/bookmarks', RESIDENT);
    expect(await screen.findByRole('tab', { name: 'Bookmarks' })).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel', { name: 'Bookmarks' });
    expect(within(panel).getByTestId('bookmark-placeholders').children).toHaveLength(3);
    expect(screen.queryByTestId('service-cards')).toBeNull();
    const pagination = within(panel).getByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(within(pagination).queryByRole('button', { name: 'Page 2' })).toBeNull();
    expect(within(pagination).getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(pagination).toHaveTextContent('Showing results 1 - 3 of 3 bookmarks');
    // The help panel stays under whichever tab is showing.
    expect(screen.getByRole('region', { name: 'Still can’t find what you’re looking for?' })).toBeInTheDocument();
  });
});

const EMPTY_SERVICES: typeof SERVICES = [];
const LOAD_ERROR = new Error('boom');

describe('AllServicesResults states', () => {
  it('renders the danger alert and invokes onRetry when error is present (taking precedence over loading)', async () => {
    const onRetry = vi.fn<() => void>();
    render(<AllServicesResults isWide={false} error={LOAD_ERROR} isLoading onRetry={onRetry} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load services');
    expect(alert).toHaveTextContent("Services couldn't be loaded right now. Try again in a moment.");
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Loading services…')).toBeNull();
  });

  it('renders the loading status message when pending with no data, and keeps cards when data exists', () => {
    const { rerender } = render(<AllServicesResults isWide={false} isLoading />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading services…');
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();

    rerender(<AllServicesResults isWide={false} isLoading services={SERVICES} />);
    expect(screen.queryByText('Loading services…')).toBeNull();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(10);
  });

  it('does not call onPageChange when clicking the already-active page button', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<AllServicesResults isWide={false} services={SERVICES} page={1} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('renders the empty-catalogue message without pagination when no services are published', () => {
    render(<AllServicesResults isWide={false} services={EMPTY_SERVICES} />);

    expect(screen.getByText('No services are published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });
});
