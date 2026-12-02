import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { PublishedService } from '../../api/services';
import { ServiceCard } from './index';

const VALID_SERVICE: PublishedService = {
  id: '91bf0155-6bc6-47d9-9b01-6c0139b287a3',
  name: 'Evacuee Registration and Assistance',
  description: 'Register for support in the event of an emergency or evacuation.',
  links: { homepage: 'https://ess.gov.bc.ca' },
};

const PADDED_SERVICE: PublishedService = { ...VALID_SERVICE, links: { homepage: '  https://ess.gov.bc.ca  ' } };
const APPLY_SERVICE: PublishedService = {
  ...VALID_SERVICE,
  name: 'Change your address',
  links: { homepage: 'https://www2.gov.bc.ca/address', apply: '  https://addresschange.gov.bc.ca/  ' },
};
const NO_APPLY_HOMEPAGE = 'https://www2.gov.bc.ca/address';
const NO_APPLY_SERVICES: readonly PublishedService[] = [
  { ...APPLY_SERVICE, links: { homepage: NO_APPLY_HOMEPAGE } },
  { ...APPLY_SERVICE, links: { homepage: NO_APPLY_HOMEPAGE, apply: '' } },
  { ...APPLY_SERVICE, links: { homepage: NO_APPLY_HOMEPAGE, apply: 'http://addresschange.gov.bc.ca/' } },
  { ...APPLY_SERVICE, links: { homepage: NO_APPLY_HOMEPAGE, apply: 'javascript:alert(1)' } },
];
const INVALID_URL_SERVICES: readonly PublishedService[] = [
  { ...VALID_SERVICE, links: { homepage: '' } },
  { ...VALID_SERVICE, links: { homepage: 'http://example.com' } },
  { ...VALID_SERVICE, links: { homepage: 'javascript:alert(1)' } },
  { ...VALID_SERVICE, links: { homepage: 'not-a-url' } },
];

describe('ServiceCard', () => {
  it('renders an article with h2 external link and description without a Get started button', () => {
    render(<ServiceCard service={VALID_SERVICE} />);

    const article = screen.getByRole('article');
    const heading = within(article).getByRole('heading', { level: 2 });
    const titleLink = within(heading).getByRole('link', {
      name: 'Evacuee Registration and Assistance (opens in a new tab)',
    });
    expect(titleLink).toHaveAttribute('href', 'https://ess.gov.bc.ca');
    expect(titleLink).toHaveAttribute('target', '_blank');
    expect(titleLink).toHaveAttribute('rel', 'noopener noreferrer');
    const icon = titleLink.querySelector('svg[aria-hidden="true"]');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('data-icon', 'arrow-up-right-from-square');

    expect(within(article).getByText(VALID_SERVICE.description)).toBeInTheDocument();
    expect(within(article).getAllByRole('link')).toHaveLength(1);
    expect(within(article).queryByText('Get started')).toBeNull();
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });

  it('supports headingLevel={3} for use inside titled sections', () => {
    render(<ServiceCard service={VALID_SERVICE} headingLevel={3} />);

    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(VALID_SERVICE.name);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('trims surrounding whitespace on valid HTTPS URLs', () => {
    render(<ServiceCard service={PADDED_SERVICE} />);

    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://ess.gov.bc.ca');
  });

  it('renders plain heading text with no links when URL is invalid', () => {
    for (const invalidService of INVALID_URL_SERVICES) {
      const { unmount } = render(<ServiceCard service={invalidService} />);
      const article = screen.getByRole('article');
      const heading = within(article).getByRole('heading', { level: 2, name: VALID_SERVICE.name });
      expect(within(heading).queryByRole('link')).toBeNull();
      expect(within(article).queryByRole('link')).toBeNull();
      unmount();
    }
  });

  it('shows an Apply button-styled link to links.apply, in the same tab, after the description', () => {
    render(<ServiceCard service={APPLY_SERVICE} />);

    const article = screen.getByRole('article');
    const apply = within(article).getByRole('link', { name: 'Apply: Change your address' });
    expect(apply).toHaveTextContent('Apply');
    expect(apply).toHaveAttribute('href', 'https://addresschange.gov.bc.ca/');
    expect(apply).not.toHaveAttribute('target');
    expect(apply).toHaveClass('bcds-react-aria-Button', 'secondary', 'small');
    expect(apply.querySelector('svg[aria-hidden="true"] path')).toHaveAttribute(
      'd',
      'M6.67 4 5.73 4.94 8.78 8 5.73 11.06 6.67 12l4-4z',
    );
    expect(
      within(article)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['https://www2.gov.bc.ca/address', 'https://addresschange.gov.bc.ca/']);
  });

  it('omits the Apply link when links.apply is missing or not a valid HTTPS URL', () => {
    for (const service of NO_APPLY_SERVICES) {
      const { unmount } = render(<ServiceCard service={service} />);
      expect(screen.queryByRole('link', { name: /^Apply/ })).toBeNull();
      unmount();
    }
  });
});
