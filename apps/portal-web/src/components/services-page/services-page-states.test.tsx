import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { cardTitles, renderServices } from '../../test-support/render-services';
import { blockedByEdge } from '../../test-support/stub-services';

vi.mock('../devtools', () => ({ Devtools: () => null }));

describe('services page states', () => {
  const FAILED = { status: 503, json: { statusCode: 503 } };

  it('Should say no services are published yet for an empty catalogue (AE10)', async () => {
    await renderServices('/services', null, () => ({
      status: 200,
      json: { items: [], total: 0, limit: 12, offset: 0 },
    }));
    expect(await screen.findByText('No services are published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });

  it('Should show it is loading until the first answer, and again rather than the last search’s No Results', async () => {
    const held = new Promise<never>(() => undefined);
    await renderServices('/services?q=zzznomatch', null, (path) => (path.includes('q=') ? undefined : held));
    await screen.findByRole('heading', { level: 2, name: 'No Results' });
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByText('Loading services…')).toHaveRole('status');
    expect(screen.queryByText('No services are published yet.')).toBeNull();
  });

  it('Should show an error whose Try again loads the services', async () => {
    let failing = true;
    await renderServices('/services', null, (path) =>
      failing && path.startsWith('/api/v1/shared/services') ? FAILED : undefined,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load services');
    expect(alert).toHaveTextContent("Services couldn't be loaded right now. Try again in a moment.");

    failing = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await cardTitles()).toHaveLength(12);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Should ask for part of the text without punctuation when the edge blocks a search, and still take another', async () => {
    await renderServices("/services?q=o'brien--", null, (path) =>
      path.includes('brien') ? blockedByEdge() : undefined,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The search was blocked');
    expect(alert).toHaveTextContent('Search for part of the text, without punctuation.');
    expect(within(alert).queryByRole('button')).toBeNull();

    const field = screen.getByRole('textbox', { name: 'Search for services' });
    expect(field).toHaveValue("o'brien--");
    await userEvent.clear(field);
    await userEvent.type(field, 'fishing{Enter}');
    expect(await cardTitles()).toEqual(['Fishing licence']);
  });

  it('Should offer Try again when the edge blocks the list without a search', async () => {
    await renderServices('/services', null, (path) =>
      path.startsWith('/api/v1/shared/services') ? blockedByEdge() : undefined,
    );
    expect(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('Should keep the cards when a later refresh fails', async () => {
    let failing = false;
    const { queryClient } = await renderServices('/services', null, (path) =>
      failing && path.startsWith('/api/v1/shared/services') ? FAILED : undefined,
    );
    expect(await cardTitles()).toHaveLength(12);
    failing = true;
    await act(() => queryClient.refetchQueries({ queryKey: ['shared', 'services'] }));
    expect(await cardTitles()).toHaveLength(12);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
