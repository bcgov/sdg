import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { App } from '../../app';
import type { CurrentUser } from '../../auth/api';
import { currentUserQueryKey } from '../../auth/use-current-user';
import { createAppRouter } from '../../router';
import { PUBLISHED_SERVICES } from '../../test-support/published-services';
import { cardTitles, renderServices } from '../../test-support/render-services';

vi.mock('../devtools', () => ({ Devtools: () => null }));

const RESIDENT: CurrentUser = { id: 'p-1', name: 'Ada Lovelace', email: null };

const namesOf = (start: number, end?: number) => PUBLISHED_SERVICES.slice(start, end).map(({ name }) => name.en);

const summary = (text: string) =>
  waitFor(() => expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(text));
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

  it('Should show the first twelve services in the order the API answers, as h2s (R29)', async () => {
    const { asked } = await renderServices();
    expect(await cardTitles()).toEqual(namesOf(0, 12));
    expect(asked).toEqual(['/api/v1/shared/services?limit=12&offset=0']);
  });

  it('Should page through all 29 services, asking for each page and keeping ?page= in the URL (R29)', async () => {
    const router = await renderServices();
    const pagination = await screen.findByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(within(pagination).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(within(pagination).getByRole('button', { name: 'Page 2' })).not.toHaveAttribute('aria-current');
    expect(pagination).toHaveTextContent('Showing results 1 - 12 of 29 services');

    await userEvent.click(within(pagination).getByRole('button', { name: 'Page 2' }));
    await summary('Showing results 13 - 24 of 29 services');
    expect(router.state.location.searchStr).toBe('?page=2');
    expect(await cardTitles()).toEqual(namesOf(12, 24));

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await summary('Showing results 25 - 29 of 29 services');
    expect(router.state.location.searchStr).toBe('?page=3');
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(await cardTitles()).toEqual(namesOf(24));

    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe(''));
    expect(router.asked.slice(0, 3)).toEqual([
      '/api/v1/shared/services?limit=12&offset=0',
      '/api/v1/shared/services?limit=12&offset=12',
      '/api/v1/shared/services?limit=12&offset=24',
    ]);
  });

  it('Should keep the current cards up while the next page loads (R29)', async () => {
    const held = Promise.withResolvers<undefined>();
    const router = await renderServices('/services', null, (path) =>
      path.endsWith('offset=12') ? held.promise : undefined,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Page 2' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));
    expect(await cardTitles()).toEqual(namesOf(0, 12));
    expect(screen.queryByText('Loading services…')).toBeNull();

    held.resolve(undefined);
    await summary('Showing results 13 - 24 of 29 services');
  });

  it('Should show the last page for a page past the end, and leave the page out of a new search (R29)', async () => {
    const router = await renderServices('/services?page=99');
    await summary('Showing results 25 - 29 of 29 services');
    expect(screen.getByRole('button', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await waitFor(() => expect(router.state.location.searchStr).toBe('?page=2'));

    await userEvent.type(screen.getByRole('textbox', { name: 'Search for services' }), 'fishing{Enter}');
    await waitFor(() => expect(router.state.location.searchStr).toBe('?q=fishing'));
    expect(await cardTitles()).toEqual(['Fishing licence']);
    await summary('Showing results 1 - 1 of 1 service');
  });

  it('Should send the search with each page of its results (R29)', async () => {
    const router = await renderServices('/services?q=where%20to%20go');
    await userEvent.click(await screen.findByRole('button', { name: 'Page 2' }));
    await summary('Showing results 13 - 24 of 29 services');
    expect(router.state.location.search).toEqual({ q: 'where to go', page: '2' });
    expect(router.asked).toEqual([
      '/api/v1/shared/services?limit=12&offset=0&q=where+to+go',
      '/api/v1/shared/services?limit=12&offset=12&q=where+to+go',
    ]);
  });

  it('Should show No Results without pagination for a search with no matches, and all services once cleared', async () => {
    const router = await renderServices('/services?q=zzznomatch');
    expect(await screen.findByRole('heading', { level: 2, name: 'No Results' })).toBeInTheDocument();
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
    expect(await cardTitles()).toHaveLength(12);
  });

  it('ends with the Still can’t find what you’re looking for? panel and its contact link', async () => {
    await renderServices();
    const panel = screen.getByRole('region', { name: 'Still can’t find what you’re looking for?' });
    expect(panel).toHaveTextContent('We can help in over 220 languages and through other accessible options.');
    const link = within(panel).getByRole('link', { name: 'Find ways to contact us (opens in a new tab)' });
    expect(link).toHaveAttribute('target', '_blank');
    expect((await screen.findByRole('navigation', { name: 'Pagination' })).compareDocumentPosition(panel)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('has no tabs for a signed-out visitor', async () => {
    await renderServices();
    expect(await cardTitles()).toHaveLength(12);
    expect(screen.queryByRole('tablist')).toBeNull();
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
    expect((await within(panel).findByTestId('service-cards')).children).toHaveLength(12);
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
