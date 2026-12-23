import { Button } from '@repo/design-system/components/button';
import { Heading } from '@repo/design-system/components/heading';
import { Link as DesignSystemLink, type LinkProps } from '@repo/design-system/components/link';
import {
  faArrowRightToBracket,
  faArrowUpRightFromSquare,
  faChevronRight,
  FontAwesomeIcon,
} from '@repo/design-system/icons';
import type { JSX } from 'react';

import { Link } from '../../link';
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

import styles from './link-page.module.css';

const page = devPage('/dev/link');

const apiRows = [
  [
    'isButton',
    'boolean',
    'false',
    'As upstream: the link takes the button styles. This repo also removes the link underline, which upstream leaves on.',
  ],
  [
    'iconLeft / iconRight',
    'ReactElement',
    '—',
    'As upstream. This repo also lines the icon up with the text on a text link; upstream sets it a few px low.',
  ],
] as const satisfies readonly PropRow[];

const label = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// #region icons
const chevronIcon = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;
const externalIcon = <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden="true" />;
const loginIcon = <FontAwesomeIcon icon={faArrowRightToBracket} aria-hidden="true" />;

function IconExamples(): JSX.Element {
  return (
    <>
      {sizes.map((size) => (
        <p key={size} className={styles[size]}>
          Text at {size} size,{' '}
          <Link to="/services" size={size} iconRight={chevronIcon}>
            View all services
          </Link>
          ,{' '}
          <Link to="/services" size={size} iconLeft={loginIcon}>
            Log in
          </Link>{' '}
          and{' '}
          <DesignSystemLink
            href="https://www2.gov.bc.ca/"
            target="_blank"
            rel="noopener noreferrer"
            size={size}
            ariaLabel="Visit gov.bc.ca (opens in a new tab)"
            iconRight={externalIcon}
          >
            gov.bc.ca
          </DesignSystemLink>
          .
        </p>
      ))}
    </>
  );
}
// #endregion icons

// #region button-links
const variants: NonNullable<LinkProps['buttonVariant']>[] = ['primary', 'secondary', 'tertiary'];
const sizes: NonNullable<LinkProps['size']>[] = ['small', 'medium', 'large'];

function VariantExamples({ variant }: Readonly<{ variant: NonNullable<LinkProps['buttonVariant']> }>): JSX.Element {
  return (
    <div className={styles['row']}>
      {sizes.map((size) => (
        <Link key={size} to="/services" isButton buttonVariant={variant} size={size}>
          {label(size)}
        </Link>
      ))}
      <Link to="/services" isButton buttonVariant={variant} danger>
        Danger
      </Link>
    </div>
  );
}
// #endregion button-links

export function LinkPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          {/* #region full-example */}
          <div className={styles['row']}>
            <Link to="/services">Browse services</Link>
            <Link to="/services" isButton buttonVariant="primary">
              Start an application
            </Link>
            <Link to="/help" isButton buttonVariant="secondary">
              Get help
            </Link>
          </div>
          {/* #endregion full-example */}
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          In an app, import the app's own <code>components/link</code>, which wraps this one with router navigation. Use
          this import directly only for a plain <code>href</code> outside the app's routes.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="icons"
        title="Links with icons"
        description="Text links with iconLeft or iconRight, in text of the same size. The icon should sit level with the text, not drop below it."
      >
        <ExamplePreview label="Links with icons" code={extractExample(source, 'icons')}>
          <div className={styles['rows']}>
            <IconExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="button-links"
        title="Links as buttons"
        description="Every button variant at each link size, then danger. None of them is underlined."
      >
        <ExamplePreview label="Links as buttons" code={extractExample(source, 'button-links')}>
          <div className={styles['rows']}>
            {variants.map((variant) => (
              <section key={variant} aria-labelledby={`link-${variant}-heading`}>
                <Heading level={3} id={`link-${variant}-heading`}>
                  {label(variant)}
                </Heading>
                <VariantExamples variant={variant} />
              </section>
            ))}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="compared"
        title="Compared with Button"
        description="A link as a button next to the real Button, at each size: they should look the same."
      >
        <ExamplePreview label="Compared with Button" code={extractExample(source, 'compared')}>
          <div className={styles['rows']}>
            {/* #region compared */}
            {sizes.map((size) => (
              <div key={size} className={styles['row']}>
                <Link to="/services" isButton buttonVariant="secondary" size={size}>
                  Link, {size}
                </Link>
                <Button variant="secondary" size={size}>
                  Button, {size}
                </Button>
              </div>
            ))}
            {/* #endregion compared */}
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              It&apos;s a real <code>&lt;a&gt;</code> (react-aria&apos;s, through BCDS), so it works with the keyboard,
              is announced as a link and can be opened in a new tab.
            </li>
            <li>
              Text links are underlined, so they aren&apos;t marked by colour alone, and every link gets the BCDS focus
              ring.
            </li>
            <li>
              A link styled as a button (<code>isButton</code>) still behaves and is announced as a link: only its look
              changes.
            </li>
            <li>Link colours come from BCDS tokens, which meet contrast requirements on white.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Write link text that says where it goes and makes sense on its own: &quot;View all services&quot;, not
              &quot;Click here&quot; or &quot;More&quot;. Screen-reader users often list a page&apos;s links out of
              context.
            </li>
            <li>
              Use a link to go somewhere and a <Link to="/dev/button">Button</Link> to do something. Don&apos;t style an
              action as a link or a page change as a button without <code>isButton</code>.
            </li>
            <li>
              Hide icons (<code>aria-hidden=&quot;true&quot;</code>); the text names the link.
            </li>
            <li>
              If a link opens a new tab, say so: put &quot;(opens in a new tab)&quot; in its <code>ariaLabel</code>,
              starting with the visible text so voice-control users can still say it.
            </li>
            <li>
              In app code, use the app&apos;s <code>components/link</code> for internal links, not a raw{' '}
              <code>&lt;a&gt;</code> or the router&apos;s <code>Link</code>, so they all get the same styling and focus
              ring.
            </li>
          </>
        }
      />

      <DevSection
        id="api"
        title="API"
        description="Every other prop is the upstream BCDS link's, passed straight through."
      >
        <PropTable caption="Props this repo changes" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
