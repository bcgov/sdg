import { Button, type ButtonProps } from '@repo/design-system/components/button';
import { ButtonGroup } from '@repo/design-system/components/button-group';
import { Heading } from '@repo/design-system/components/heading';
import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import type { JSX } from 'react';

import { Link } from '../../link';
import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './button-page.module.css';

const page = devPage('/dev/button');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/?path=/docs/inputs-and-controls-button--docs';

const label = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// #region variants
const variants: NonNullable<ButtonProps['variant']>[] = ['primary', 'secondary', 'tertiary', 'link'];
const sizes: NonNullable<ButtonProps['size']>[] = ['xsmall', 'small', 'medium', 'large'];

function VariantExamples({ variant }: Readonly<{ variant: NonNullable<ButtonProps['variant']> }>): JSX.Element {
  return (
    <div className={styles['rows']}>
      <div className={styles['buttons']}>
        {sizes.map((size) => (
          <Button key={size} variant={variant} size={size}>
            {label(size)}
          </Button>
        ))}
      </div>
      <div className={styles['buttons']}>
        <Button variant={variant} danger>
          Danger
        </Button>
        <Button variant={variant} isDisabled>
          Disabled
        </Button>
      </div>
    </div>
  );
}
// #endregion variants

export function ButtonPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          {/* #region full-example */}
          <ButtonGroup ariaLabel="Form actions">
            <Button variant="primary">Submit</Button>
            <Button variant="secondary">Save for later</Button>
            <Button variant="tertiary">Cancel</Button>
          </ButtonGroup>
          {/* #endregion full-example */}
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="variants"
        title="Variants and sizes"
        description="Every variant at each size, then its danger and disabled states."
      >
        <ExamplePreview label="Variants and sizes" code={extractExample(source, 'variants')}>
          <div className={styles['rows']}>
            {variants.map((variant) => (
              <section key={variant} aria-labelledby={`button-${variant}-heading`}>
                <Heading level={3} id={`button-${variant}-heading`}>
                  {label(variant)}
                </Heading>
                <VariantExamples variant={variant} />
              </section>
            ))}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="button-or-link" title="Button or link?">
        <p>
          Use <code>Button</code> for an action on the page: submitting a form, saving, opening a dialog. When it takes
          the user to another page, use a link styled as a button (<code>Link</code> with <code>isButton</code>)
          instead, so it behaves like a link: it can be opened in a new tab and shows its address. See the{' '}
          <Link to="/dev/link">Link page</Link>.
        </p>
        <ExamplePreview label="Button or link" code={extractExample(source, 'button-or-link')}>
          <div className={styles['buttons']}>
            {/* #region button-or-link */}
            <Button variant="primary">Save</Button>
            <Link to="/services" isButton buttonVariant="secondary">
              Browse services
            </Link>
            {/* #endregion button-or-link */}
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              It&apos;s a real <code>&lt;button&gt;</code> (react-aria&apos;s, through BCDS), so Enter and Space press
              it and it&apos;s announced as a button.
            </li>
            <li>It gets the BCDS focus ring when focused from the keyboard.</li>
            <li>
              Every size is at least 24px high, the WCAG minimum target size. Small and up are larger, so they&apos;re
              easier to hit on touch screens.
            </li>
            <li>
              <code>isDisabled</code> sets the native <code>disabled</code> attribute: the button can&apos;t be pressed,
              is skipped by Tab and is announced as unavailable.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Write a label that says what happens: &quot;Submit application&quot;, not &quot;OK&quot;. If several
              buttons share a label (&quot;Edit&quot; in each row), give each an <code>aria-label</code> that adds the
              subject, starting with the visible text.
            </li>
            <li>
              Give an icon-only button (<code>isIconButton</code>) an <code>aria-label</code>, and hide its icon.
            </li>
            <li>
              Avoid disabled buttons where you can. A disabled button can&apos;t be focused, so screen-reader users may
              not find it, and nobody is told why it&apos;s disabled. Prefer leaving it enabled and explaining
              what&apos;s missing when it&apos;s pressed.
            </li>
            <li>
              Don&apos;t rely on <code>danger</code>&apos;s colour alone: the label should say it&apos;s destructive
              (&quot;Delete application&quot;).
            </li>
            <li>
              Group related buttons in a <code>ButtonGroup</code> with an <code>ariaLabel</code>, and put the main
              action first.
            </li>
            <li>Use xsmall only where space is really tight: at 24px it just meets the minimum target size.</li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Button as BCDS ships it. For its full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS Button docs</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
