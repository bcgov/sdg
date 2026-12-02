import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { PublishedService } from '../../api/services';
import { ServiceCard } from './index';

const VALID_SERVICE: PublishedService = {
  id: '91bf0155-6bc6-47d9-9b01-6c0139b287a3',
  name: 'Evacuee Registration and Assistance',
  description: 'Register for support in the event of an emergency or evacuation.',
  url: 'https://ess.gov.bc.ca',
};

const PADDED_SERVICE: PublishedService = { ...VALID_SERVICE, url: '  https://ess.gov.bc.ca  ' };
const INVALID_URL_SERVICES: readonly PublishedService[] = [
  { ...VALID_SERVICE, url: '' },
  { ...VALID_SERVICE, url: 'http://example.com' },
  { ...VALID_SERVICE, url: 'javascript:alert(1)' },
  { ...VALID_SERVICE, url: 'not-a-url' },
];

describe('ServiceCard', () => {
  it('renders an article with h2 link, description, and Get started button when URL is valid HTTPS', () => {
    render(<ServiceCard service={VALID_SERVICE} />);

    const article = screen.getByRole('article');
    const heading = within(article).getByRole('heading', { level: 2 });
    const titleLink = within(heading).getByRole('link', {
      name: 'Evacuee Registration and Assistance (opens in a new tab)',
    });
    expect(titleLink).toHaveAttribute('href', 'https://ess.gov.bc.ca');
    expect(titleLink).toHaveAttribute('target', '_blank');
    expect(titleLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(titleLink.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    expect(within(article).getByText(VALID_SERVICE.description)).toBeInTheDocument();

    const getStarted = within(article).getByRole('link', {
      name: 'Get started with Evacuee Registration and Assistance (opens in a new tab)',
    });
    expect(getStarted).toHaveAttribute('href', 'https://ess.gov.bc.ca');
    expect(getStarted).toHaveAttribute('target', '_blank');
    expect(getStarted).toHaveAttribute('rel', 'noopener noreferrer');
    expect(getStarted).toHaveTextContent('Get started');
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });

  it('supports headingLevel={3} for use inside titled sections', () => {
    render(<ServiceCard service={VALID_SERVICE} headingLevel={3} />);

    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(VALID_SERVICE.name);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('trims surrounding whitespace on valid HTTPS URLs', () => {
    render(<ServiceCard service={PADDED_SERVICE} />);

    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('href', 'https://ess.gov.bc.ca');
    }
  });

  it('renders plain heading text and omits the footer when URL is invalid', () => {
    for (const invalidService of INVALID_URL_SERVICES) {
      const { unmount } = render(<ServiceCard service={invalidService} />);
      const article = screen.getByRole('article');
      const heading = within(article).getByRole('heading', { level: 2, name: VALID_SERVICE.name });
      expect(within(heading).queryByRole('link')).toBeNull();
      expect(within(article).queryByRole('link')).toBeNull();
      expect(article.children).toHaveLength(2);
      unmount();
    }
  });
});
