import { Badge } from '@repo/design-system/components/badge';
import { Card } from '@repo/design-system/components/card';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Link } from '@repo/design-system/components/link';
import {
  faArrowUpRightFromSquare,
  faAt,
  faFax,
  faPhone,
  faTty,
  faVideo,
  FontAwesomeIcon,
  type IconDefinition,
} from '@repo/design-system/icons';
import type { JSX } from 'react';

import type { ContactItem, ContactType } from '../../contact-information';
import { SERVICE_BC_CONTACTS, SERVICE_BC_HOURS } from '../../contact-information/service-bc';
import { SupplementaryBlock } from '../../supplementary-block';
import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './supplementary-block-page.module.css';

const page = devPage('/dev/supplementary-block');

const apiRows = [
  ['title', 'string', '—', 'Required. The title bar’s text: the block’s h2, which also names the <section>.'],
  [
    'tone',
    "'dark' | 'light'",
    '—',
    'Required. dark is white on BC blue (Contact information); light is dark text on light blue (Find more services).',
  ],
  [
    'spacing',
    "'medium' | 'large'",
    '—',
    'Required. The body’s padding, and the gap between its blocks unless gap is set: 16px or 24px.',
  ],
  ['gap', "'medium' | 'large'", 'spacing', 'Overrides the gap between the body’s blocks, e.g. 24px padding, 16px gap.'],
  [
    'headingInset',
    "'medium' | 'large'",
    "'medium'",
    'The title bar’s padding: 4px × 16px or 8px × 24px. Use large with spacing="large" so the title lines up with the body.',
  ],
  ['description', 'string', '—', 'A paragraph at the top of the body.'],
  ['children', 'ReactNode', '—', 'Required. The body content, below the description.'],
] as const satisfies readonly PropRow[];

const EXTERNAL_ICON = <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden="true" />;

// #region full-example
function FullExample(): JSX.Element {
  return (
    <SupplementaryBlock
      title="Still can’t find what you’re looking for?"
      tone="light"
      spacing="large"
      gap="medium"
      headingInset="large"
      description="Service BC can guide you through Government of British Columbia programs and services."
    >
      <div>
        <Link
          href="https://www2.gov.bc.ca/gov/content/home/get-help-with-government-services"
          target="_blank"
          rel="noopener noreferrer"
          isButton
          buttonVariant="secondary"
          iconRight={EXTERNAL_ICON}
          ariaLabel="Find ways to contact us (opens in a new tab)"
        >
          Find ways to contact us
        </Link>
      </div>
    </SupplementaryBlock>
  );
}
// #endregion full-example

// #region with-cards
const contactBadge = (icon: IconDefinition) => <Badge icon={icon} variant="blue" />;

const CONTACT_BADGES: Record<ContactType, JSX.Element> = {
  phone: contactBadge(faPhone),
  fax: contactBadge(faFax),
  email: contactBadge(faAt),
  vrs: contactBadge(faVideo),
  tdd: contactBadge(faTty),
};

/** A `mailto:` link for an address, a `tel:` link (digits and a leading +) for a number. */
const contactHref = (type: ContactType, value: string) =>
  type === 'email' ? `mailto:${value}` : `tel:${value.replace(/[^\d+]/g, '')}`;

function ContactCard({ item }: Readonly<{ item: ContactItem }>): JSX.Element {
  return (
    <Card orientation="horizontal" title={item.label} titleElement="h3" badge={CONTACT_BADGES[item.type]}>
      <ul className={styles['entries']}>
        {item.description.map(({ label, value }) => (
          <li key={`${label ?? ''}:${value}`} className={styles['entry']}>
            {label !== undefined && <span>{label}</span>}
            <Link href={contactHref(item.type, value)}>{value}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function WithCardsExample(): JSX.Element {
  return (
    <SupplementaryBlock title="Contact information" tone="dark" spacing="medium" description={SERVICE_BC_HOURS}>
      <ul className={styles['cards']}>
        {SERVICE_BC_CONTACTS.map((item) => (
          <li key={`${item.type}:${item.label}`}>
            <ContactCard item={item} />
          </li>
        ))}
      </ul>
    </SupplementaryBlock>
  );
}
// #endregion with-cards

export function SupplementaryBlockPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <InlineAlert
        variant="info"
        title="Rough page"
        description="SupplementaryBlock lives in portal-web (src/components/supplementary-block), not the design system. This page is a first pass; its API may change if it moves."
      />

      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <div className={styles['narrow']}>
            <FullExample />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use it for supporting content beside or below a page&apos;s main content: contact details, help, or links to
          other services. Portal-web uses it for Contact information, Find more services and &quot;Still can&apos;t find
          what you&apos;re looking for?&quot;. Import it relatively from another component&apos;s folder:
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection id="tones" title="Tones" description="tone sets the title bar's colours; the body is always white.">
        <ExamplePreview label="Tones" code={extractExample(source, 'tones')}>
          <div className={styles['grid']}>
            {/* #region tones */}
            <SupplementaryBlock title="Dark" tone="dark" spacing="medium" description="White on BC blue.">
              <p>Used for Contact information.</p>
            </SupplementaryBlock>
            <SupplementaryBlock title="Light" tone="light" spacing="medium" description="Dark text on light blue.">
              <p>Used for Find more services.</p>
            </SupplementaryBlock>
            {/* #endregion tones */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="spacing" title="Spacing">
        <p>
          <code>spacing</code> sets the body&apos;s padding and the gap between its blocks. <code>gap</code> overrides
          just the gap, and <code>headingInset</code> sets the title bar&apos;s padding. Pair{' '}
          <code>headingInset=&quot;large&quot;</code> with <code>spacing=&quot;large&quot;</code>, so the title and body
          share a left edge.
        </p>
        <ExamplePreview label="Spacing" code={extractExample(source, 'spacing')}>
          <div className={styles['grid']}>
            {/* #region spacing */}
            <SupplementaryBlock title="Medium" tone="light" spacing="medium" description="16px padding and gap.">
              <p>Second block.</p>
            </SupplementaryBlock>
            <SupplementaryBlock
              title="Large, large inset"
              tone="light"
              spacing="large"
              headingInset="large"
              description="24px padding and gap; the title lines up with the body."
            >
              <p>Second block.</p>
            </SupplementaryBlock>
            <SupplementaryBlock
              title="Large, medium gap"
              tone="light"
              spacing="large"
              gap="medium"
              headingInset="large"
              description="24px padding, 16px gap."
            >
              <p>Second block.</p>
            </SupplementaryBlock>
            {/* #endregion spacing */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="with-cards" title="With cards">
        <p>
          The home page&apos;s Contact information block, with each way to get in touch in a <code>Card</code> instead
          of a plain list item. The cards use the <code>horizontal</code> orientation, so the badge sits on the left as
          it does on the home page. It uses the same Service BC data. The cards are in a list, so screen readers say how
          many there are, and their titles are <code>h3</code>s under the block&apos;s <code>h2</code>.
        </p>
        <ExamplePreview label="With cards" code={extractExample(source, 'with-cards')}>
          <WithCardsExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              The block is a <code>&lt;section&gt;</code> named by its title, so it&apos;s a region landmark
              screen-reader users can jump to.
            </li>
            <li>Both tones use BCDS token colours with enough contrast for the title&apos;s bold body text.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              The title is always an <code>h2</code>. Place the block where an <code>h2</code> fits the outline, and
              start headings inside it at <code>h3</code>.
            </li>
            <li>Keep titles distinct from the page&apos;s other sections, so the regions can be told apart.</li>
            <li>
              For a link that opens a new tab, say so in its accessible name, e.g. &quot;Find ways to contact us (opens
              in a new tab)&quot;.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="SupplementaryBlock props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
