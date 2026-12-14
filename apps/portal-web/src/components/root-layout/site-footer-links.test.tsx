import { SdgFooter } from '@repo/shared-ui/footer/react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SiteFooterLinks } from './site-footer-links';

describe('SiteFooterLinks', () => {
  it('gives <sdg-footer> Disclaimer, Privacy, Accessibility and Copyright, each opening its gov.bc.ca page in a new tab', () => {
    const { container } = render(
      <SdgFooter>
        <SiteFooterLinks />
      </SdgFooter>,
    );
    const links = [...container.querySelectorAll<HTMLAnchorElement>('sdg-footer > a')];
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Disclaimer', 'https://www2.gov.bc.ca/gov/content/home/disclaimer'],
      ['Privacy', 'https://www2.gov.bc.ca/gov/content/home/privacy'],
      ['Accessibility', 'https://www2.gov.bc.ca/gov/content/home/accessible-government'],
      ['Copyright', 'https://www2.gov.bc.ca/gov/content/home/copyright'],
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('slot', 'links');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAccessibleName(`${link.textContent} (opens in a new tab)`);
    }
    // The element is defined (test-setup.ts), so its shadow root lists them under its footer landmark.
    const slot = container
      .querySelector('sdg-footer')
      ?.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="links"]');
    expect(slot?.assignedElements()).toEqual(links);
  });
});
