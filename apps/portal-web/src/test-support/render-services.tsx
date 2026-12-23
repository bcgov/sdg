import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';

import { App } from '../app';
import type { CurrentUser } from '../auth/api';
import { currentUserQueryKey } from '../auth/use-current-user';
import { createAppRouter } from '../router';
import { stubServices } from './stub-services';

/**
 * The page over the published services, or `answer`'s. Signed out unless a `user` is given, which is seeded into the
 * session cache as if portal-api had answered; the session's keep-alive then answers too, or its 401 would sign the
 * user out.
 */
export async function renderServices(
  path = '/services',
  user: CurrentUser | null = null,
  answer: Parameters<typeof stubServices>[0] = () => undefined,
) {
  const asked = stubServices((requested) => {
    if (user && requested === '/api/auth/keep-alive') return Response.json({ idleExpiresAt: Date.now() + 1_800_000 });
    return answer(requested);
  });
  const queryClient = new QueryClient();
  queryClient.setQueryData(currentUserQueryKey, user);
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<App queryClient={queryClient} router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Services' });
  return Object.assign(router, { asked, queryClient });
}

/** The Services page's cards, once there are any, by title. */
export const cardTitles = async () => {
  const cards = await screen.findByTestId('service-cards');
  return within(cards)
    .getAllByRole('article')
    .map((article) => within(article).getByRole('heading', { level: 2 }).textContent);
};
