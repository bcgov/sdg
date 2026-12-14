interface FooterLink {
  label: string;
  href: string;
}

/** gov.bc.ca's policy pages, listed under the shared footer's "More Info"; each opens in a new tab. */
const LINKS: readonly FooterLink[] = [
  { label: 'Disclaimer', href: 'https://www2.gov.bc.ca/gov/content/home/disclaimer' },
  { label: 'Privacy', href: 'https://www2.gov.bc.ca/gov/content/home/privacy' },
  { label: 'Accessibility', href: 'https://www2.gov.bc.ca/gov/content/home/accessible-government' },
  { label: 'Copyright', href: 'https://www2.gov.bc.ca/gov/content/home/copyright' },
];

/** The portal's `<sdg-footer>` links (`slot="links"`); the rest of the footer is shared-ui's. */
export function SiteFooterLinks() {
  return LINKS.map(({ label, href }) => (
    <a
      key={label}
      slot="links"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (opens in a new tab)`}
    >
      {label}
    </a>
  ));
}
