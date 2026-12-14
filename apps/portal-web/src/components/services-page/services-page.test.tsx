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
import { ServicesPagination } from './pagination';
import { AllServicesResults } from './results';

const capturedPress = vi.hoisted((): { previous?: () => void; next?: () => void } => ({}));

vi.mock(import('@repo/design-system/components/button'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    Button: (props) => {
      const { onPress } = props;
      if (props['aria-label'] === 'Previous page' && onPress) {
        capturedPress.previous = () =>
          onPress({
            type: 'press',
            pointerType: 'mouse',
            target: document.body,
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            x: 0,
            y: 0,
            continuePropagation: () => undefined,
          });
      }
      if (props['aria-label'] === 'Next page' && onPress) {
        capturedPress.next = () =>
          onPress({
            type: 'press',
            pointerType: 'mouse',
            target: document.body,
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            x: 0,
            y: 0,
            continuePropagation: () => undefined,
          });
      }
      return <actual.Button {...props} />;
    },
  };
});

vi.mock('../devtools', () => ({ Devtools: () => null }));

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
  it('has the Services heading, its description and the services search with no filter sidebar', async () => {
    await renderServices();
    const main = screen.getByRole('main');
    expect(
      within(main).getByText('Find online application forms, service websites and government apps.'),
    ).toBeInTheDocument();
    const search = main.querySelector<HTMLElement>('search')!;
    expect(within(search).getByRole('textbox', { name: 'Search for services' })).toHaveValue('');
    expect(within(search).getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'submit');
    expect(screen.queryByRole('complementary', { name: 'Search tools' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search tools' })).toBeNull();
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

  it('shows twelve service cards sorted A-Z as h2s on page 1', async () => {
    await renderServices();
    const cards = screen.getByTestId('service-cards');
    const articles = within(cards).getAllByRole('article');
    expect(articles).toHaveLength(12);
    expect(articles.map((article) => within(article).getByRole('heading', { level: 2 }).textContent)).toEqual(
      SERVICES.slice(0, 12).map((service) => service.name),
    );
  });

  it('pages through all 29 services at 12 per page and syncs ?page= in the URL', async () => {
    const router = await renderServices();
    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(within(pagination).getByRole('button', { name: 'Next page' })).toBeEnabled();
    expect(within(pagination).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(within(pagination).getByRole('button', { name: 'Page 2' })).not.toHaveAttribute('aria-current');
    expect(pagination).toHaveTextContent('Showing results 1 - 12 of 29 services');

    await userEvent.click(within(pagination).getByRole('button', { name: 'Page 2' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 13 - 24 of 29 services',
    );
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(12);

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=3'));
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 25 - 29 of 29 services',
    );
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(5);

    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe(''));
  });

  it('clamps out-of-range page numbers and resets page on a new search', async () => {
    const router = await renderServices('/services?page=99');
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 25 - 29 of 29 services',
    );
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));

    const field = screen.getByRole('textbox', { name: 'Search for services' });
    await userEvent.type(field, 'health{Enter}');
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=health'));
  });

  it('preserves an active search query across pagination transitions', async () => {
    const router = await renderServices('/services?q=your');
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 1 - 12 of 14 services',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=your&page=2'));
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 13 - 14 of 14 services',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=your'));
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
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(12);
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
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(12);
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
    expect(within(panel).getByTestId('service-cards').children).toHaveLength(12);
    expect(within(panel).getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Showing results 1 - 12 of 29 services',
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

  it('does not navigate when clearing an unsubmitted search without a URL query', async () => {
    const router = await renderServices('/services');
    const field = screen.getByRole('textbox', { name: 'Search for services' });

    await userEvent.type(field, 'dog');
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(field).toHaveValue('');
    expect(router.state.location.searchStr).toBe('');
  });

  it('does not navigate when clicking the already-selected Services tab', async () => {
    const router = await renderServices('/services', RESIDENT);
    const allTab = await screen.findByRole('tab', { name: 'All Services' });
    await userEvent.click(allTab);
    expect(router.state.location.pathname).toBe('/services');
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
    render(<AllServicesResults error={LOAD_ERROR} isLoading onRetry={onRetry} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load services');
    expect(alert).toHaveTextContent("Services couldn't be loaded right now. Try again in a moment.");
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Loading services…')).toBeNull();
  });

  it('renders the loading status message when pending with no data, and keeps cards when data exists', () => {
    const { rerender } = render(<AllServicesResults isLoading />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading services…');
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();

    rerender(<AllServicesResults isLoading services={SERVICES} />);
    expect(screen.queryByText('Loading services…')).toBeNull();
    expect(within(screen.getByTestId('service-cards')).getAllByRole('article')).toHaveLength(12);
  });

  it('does not call onPageChange when clicking the already-active page button', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<AllServicesResults services={SERVICES} page={1} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('renders the empty-catalogue message when services is omitted or empty', () => {
    const { rerender } = render(<AllServicesResults services={EMPTY_SERVICES} />);

    expect(screen.getByText('No services are published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();

    rerender(<AllServicesResults />);
    expect(screen.getByText('No services are published yet.')).toBeInTheDocument();
  });

  it('handles ServicesPagination clicks safely when onPageChange is omitted', async () => {
    render(<ServicesPagination pageCount={3} currentPage={2} summary="Showing results 13 - 24 of 29 services" />);
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  });

  it('guards goToPrevious and goToNext when already at page bounds', () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<ServicesPagination pageCount={1} currentPage={1} onPageChange={onPageChange} summary="1 result" />);

    capturedPress.previous?.();
    capturedPress.next?.();

    expect(onPageChange).not.toHaveBeenCalled();
  });
});
