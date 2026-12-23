import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import type { ServiceSummary } from '../../api/services';
import { ServiceCard } from './index';

const SERVICE: ServiceSummary = {
  id: '91bf0155-6bc6-47d9-9b01-6c0139b287a3',
  name: { en: 'Evacuee Registration and Assistance' },
  description: { en: 'Register for support in the event of an emergency or evacuation.' },
  sdg: { accessURL: 'https://ess.example/' },
};
const GUIDE = `/services/${SERVICE.id}`;
const UNDESCRIBED: ServiceSummary = { ...SERVICE, description: null };

async function renderCard(card: ReactNode) {
  const rootRoute = createRootRoute();
  const index = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => card });
  const router = createRouter({
    routeTree: rootRoute.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  return screen.findByRole('article');
}

describe('ServiceCard', () => {
  it('Should open the service in a new tab from its h2 title, and its guide from the icon', async () => {
    const article = await renderCard(<ServiceCard service={SERVICE} />);

    const heading = within(article).getByRole('heading', { level: 2 });
    const title = within(heading).getByRole('link', {
      name: 'Evacuee Registration and Assistance (opens in a new tab)',
    });
    expect(title).toHaveAttribute('href', 'https://ess.example/');
    expect(title).toHaveAttribute('target', '_blank');
    const details = within(article).getByRole('link', {
      name: 'View details of Evacuee Registration and Assistance',
    });
    expect(details).toHaveAttribute('href', GUIDE);
    expect(details).not.toHaveAttribute('target');
    expect(
      within(article).getByText('Register for support in the event of an emergency or evacuation.'),
    ).toBeInTheDocument();
    expect(within(article).getAllByRole('link')).toEqual([title, details]);
  });

  it.each([null, 'http://ess.example/', 'javascript:alert(1)'])(
    'Should link the title to the guide when the web address is %s',
    async (accessURL) => {
      const service: ServiceSummary = { ...SERVICE, sdg: { accessURL } };
      const article = await renderCard(<ServiceCard service={service} />);
      const link = within(article).getByRole('link', { name: 'Evacuee Registration and Assistance' });
      expect(link).toHaveAttribute('href', GUIDE);
      expect(link).not.toHaveAttribute('target');
    },
  );

  it('Should take heading level 3 inside a titled section', async () => {
    const article = await renderCard(<ServiceCard service={SERVICE} headingLevel={3} />);

    expect(within(article).getByRole('heading', { level: 3 })).toHaveTextContent('Evacuee Registration and Assistance');
    expect(within(article).queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('Should show the title alone for a service without a description', async () => {
    const article = await renderCard(<ServiceCard service={UNDESCRIBED} />);
    expect(article.textContent).toBe('Evacuee Registration and Assistance');
  });
});
