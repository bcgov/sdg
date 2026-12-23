import { Badge, type BadgeProps } from '@repo/design-system/components/badge';
import { faAt, faPhone, faShop, faUserGear } from '@repo/design-system/icons';
import type { JSX } from 'react';

import bcscAppLogo from '../../help-page/bcsc-app-logo.png';
import logoSquareBc from '../../help-page/logo-square-bc.svg';
import { AccessibilityNotes } from '../accessibility-notes';
import { AnatomyTable, type AnatomyRow } from '../anatomy-table';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './badge-page.module.css';

const page = devPage('/dev/badge');

const usageCode = `import { Badge } from '@repo/design-system/components/badge';
import { faPhone } from '@repo/design-system/icons';`;

const apiRows = [
  [
    'icon',
    'IconDefinition | ReactElement',
    '—',
    'Required. A Font Awesome icon (faPhone), or an element such as an SVG or image logo (<img src={logo} alt="" />).',
  ],
  [
    'size',
    "'medium' | 'xlarge'",
    "'medium'",
    'The icon frame: 20px or 32px. A Font Awesome glyph fills 80% of it; a logo fills all of it.',
  ],
  [
    'variant',
    "'secondary' | 'link' | 'lightBlue' | 'blue'",
    "'secondary'",
    'Glyph colour and background. lightBlue and blue add a circle.',
  ],
  ['title', 'string', '—', 'Names the badge for assistive technology. Without it the badge is decorative and hidden.'],
  ['className', 'string', '—', 'Added to the root, after the badge’s own classes.'],
] as const satisfies readonly PropRow[];

const variants: { variant: NonNullable<BadgeProps['variant']>; description: string }[] = [
  { variant: 'secondary', description: 'Secondary colour, no background' },
  { variant: 'link', description: 'Link colour, no background' },
  { variant: 'lightBlue', description: 'Link colour on a light-blue circle' },
  { variant: 'blue', description: 'White on a blue circle' },
];

const anatomyRows: readonly AnatomyRow[] = [
  { id: 'icon', region: 'Icon or logo', prop: <code>icon</code> },
  { id: 'colour', region: 'Colour and circle', prop: <code>variant</code> },
  { id: 'size', region: 'Icon frame (20 or 32px)', prop: <code>size</code> },
  {
    id: 'name',
    region: 'Accessible name',
    prop: (
      <>
        <code>title</code>; without it the badge is hidden
      </>
    ),
  },
];

// #region full-example
function FullExample(): JSX.Element {
  return (
    <ul className={styles['list']}>
      <li>
        <Badge icon={faPhone} variant="blue" />
        Phone: 1-800-663-7867
      </li>
      <li>
        <Badge icon={faAt} variant="blue" />
        Email: servicebc@gov.bc.ca
      </li>
      <li>
        <Badge icon={faShop} variant="lightBlue" />
        Find a Service BC location
      </li>
    </ul>
  );
}
// #endregion full-example

// #region variants
function VariantExamples(): JSX.Element {
  return (
    <>
      {variants.map(({ variant, description }) => (
        <div key={variant} className={styles['row']}>
          <Badge icon={faUserGear} variant={variant} />
          <Badge icon={faUserGear} variant={variant} size="xlarge" />
          <span>
            <code>{variant}</code>: {description}
          </span>
        </div>
      ))}
    </>
  );
}
// #endregion variants

// #region logos
const bcLogo = <img src={logoSquareBc} alt="" />;
const bcscLogo = <img src={bcscAppLogo} alt="" />;

function LogoExamples(): JSX.Element {
  return (
    <>
      <div className={styles['row']}>
        <Badge icon={bcLogo} />
        <Badge icon={bcLogo} size="xlarge" />
        <span>BC logo (SVG)</span>
      </div>
      <div className={styles['row']}>
        <Badge icon={bcscLogo} variant="lightBlue" />
        <Badge icon={bcscLogo} size="xlarge" />
        <span>BC Services Card app logo (PNG)</span>
      </div>
    </>
  );
}
// #endregion logos

export function BadgePage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use <code>Badge</code> for an icon or logo that stands on its own beside content, such as a list item or a
          card (Card takes one as its <code>badge</code>). It always takes up 40px, so badges line up whatever their
          size or background. Icons inside buttons, links, tags, fields and text are plain icons instead: see the Icons
          page.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection
        id="variants"
        title="Variants and sizes"
        description="Each variant at medium (20px) and xlarge (32px). Every badge sits in the same 40px space."
      >
        <ExamplePreview label="Variants and sizes" code={extractExample(source, 'variants')}>
          <div className={styles['rows']}>
            <VariantExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <AnatomyTable component="Badge" caption="Badge parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="logos" title="SVG and image logos">
        <p>
          Pass an element instead of a Font Awesome icon, such as an <code>&lt;img&gt;</code> of an SVG or PNG logo,
          with <code>alt=&quot;&quot;</code>. A logo fills the whole frame and keeps its own colours, so it doesn&apos;t
          take the variant&apos;s glyph colour.
        </p>
        <ExamplePreview label="SVG and image logos" code={extractExample(source, 'logos')}>
          <div className={styles['rows']}>
            <LogoExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              Without a <code>title</code>, the badge is hidden from screen readers (<code>aria-hidden</code>), icon and
              logo alike.
            </li>
            <li>
              With a <code>title</code>, it&apos;s an image (<code>role=&quot;img&quot;</code>) named by the title.
            </li>
            <li>Glyph and circle colours come from BCDS tokens.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Leave it decorative when the text next to it says the same thing, which is almost always. A{' '}
              <code>title</code> that repeats the text makes screen readers say it twice.
            </li>
            <li>
              Give it a <code>title</code> only when it carries meaning the text doesn&apos;t, and keep it short
              (&quot;Phone&quot;).
            </li>
            <li>
              Pass logos with <code>alt=&quot;&quot;</code>. The badge&apos;s <code>title</code>, not the image&apos;s{' '}
              <code>alt</code>, names it.
            </li>
            <li>
              Don&apos;t use the badge&apos;s colour alone to mean something, such as a status: say it in text too.
            </li>
            <li>
              A badge isn&apos;t interactive. To make one clickable, put it inside a link or button that has its own
              name, or use a card&apos;s title link.
            </li>
          </>
        }
      >
        <p>
          A badge is decorative by default and hidden from assistive technology, because the text beside it says the
          same thing. Give it a <code>title</code> only when it carries meaning that isn&apos;t written next to it; it
          then becomes an image with that name.
        </p>
        <ExamplePreview label="Accessibility" code={extractExample(source, 'accessibility')}>
          <div className={styles['row']}>
            {/* #region accessibility */}
            <Badge icon={faPhone} variant="blue" />
            <Badge icon={faPhone} variant="blue" title="Phone" />
            {/* #endregion accessibility */}
          </div>
        </ExamplePreview>
      </AccessibilityNotes>

      <DevSection id="api" title="API">
        <PropTable caption="Badge props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
