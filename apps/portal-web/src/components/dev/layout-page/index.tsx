import { useMemo, type JSX } from 'react';

import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { WorkInProgress } from '../work-in-progress';

import styles from './layout-page.module.css';

const page = devPage('/dev/layout');

/** A design token, its value as `@bcgov/design-tokens` 5.1.0 defines it, and an optional note. */
type TokenRow = readonly [token: string, value: string, note?: string];

const marginRows: readonly TokenRow[] = [
  ['--layout-margin-hair', '0.125rem (2px)'],
  ['--layout-margin-xsmall', '0.25rem (4px)'],
  ['--layout-margin-small', '0.5rem (8px)', 'The default'],
  ['--layout-margin-medium', '1rem (16px)'],
  ['--layout-margin-large', '1.5rem (24px)'],
  ['--layout-margin-xlarge', '2rem (32px)'],
  ['--layout-margin-xxlarge', '2.5rem (40px)'],
  ['--layout-margin-xxxlarge', '3rem (48px)'],
  ['--layout-margin-huge', '3.5rem (56px)'],
];

const paddingRows: readonly TokenRow[] = [
  ['--layout-padding-hair', '0.125rem (2px)'],
  ['--layout-padding-xsmall', '0.25rem (4px)'],
  ['--layout-padding-small', '0.5rem (8px)'],
  ['--layout-padding-medium', '1rem (16px)', 'The default'],
  ['--layout-padding-large', '1.5rem (24px)'],
  ['--layout-padding-xlarge', '2rem (32px)'],
];

const borderWidthRows: readonly TokenRow[] = [
  ['--layout-border-width-small', '1px', 'Card and field borders'],
  ['--layout-border-width-medium', '2px', 'Focus rings'],
  ['--layout-border-width-large', '4px', "Accents, such as Card's highlighted border"],
];

const radiusRows: readonly TokenRow[] = [
  ['--layout-border-radius-small', '2px'],
  ['--layout-border-radius-medium', '4px', 'Cards and images in cards'],
  ['--layout-border-radius-large', '6px'],
  ['--layout-border-radius-circular', '9999px', "Circles, such as Avatar and Badge's background"],
];

const usageCode = `/* main.tsx loads the tokens once, with BCDS's styles. */
${importCode(page)}

/* Then, in any CSS Module: */
.panel {
  padding: var(--layout-padding-medium);
  border: var(--layout-border-width-small) solid var(--surface-color-border-default);
  border-radius: var(--layout-border-radius-medium);
}

.panel + .panel {
  margin-top: var(--layout-margin-large);
}`;

const containerQueryCode = `/* The component sizes itself to the space it's given, wherever it's placed. */
.wrapper {
  container-type: inline-size;
}

@container (width < 48rem) {
  .row {
    flex-direction: column;
  }
}`;

const sharedMediaCode = `/* Bootstrap's breakpoints, mobile first: start with the narrow layout, then add to it as the screen widens. */
@custom-media --sm (width >= 36rem);    /* 576px */
@custom-media --md (width >= 48rem);    /* 768px */
@custom-media --lg (width >= 62rem);    /* 992px */
@custom-media --xl (width >= 75rem);    /* 1200px */
@custom-media --xxl (width >= 87.5rem); /* 1400px */

.columns {
  grid-template-columns: 1fr;
}

@media (--md) {
  .columns {
    grid-template-columns: 1fr 1fr;
  }
}`;

/** Bootstrap's breakpoint names and the widths they start at. */
const sharedBreakpoints: readonly (readonly [name: string, from: string, typically: string])[] = [
  ['xs', '0', 'Phones, portrait'],
  ['sm', '576px', 'Phones, landscape'],
  ['md', '768px', 'Tablets'],
  ['lg', '992px', 'Laptops and small desktops'],
  ['xl', '1200px', 'Desktops'],
  ['xxl', '1400px', 'Large desktops'],
];

function SharedBreakpoints(): JSX.Element {
  return (
    <div className={styles['scroller']}>
      <table className={styles['table']}>
        <caption className={styles['caption']}>Bootstrap breakpoints</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">From</th>
            <th scope="col">Typically</th>
          </tr>
        </thead>
        <tbody>
          {sharedBreakpoints.map(([name, from, typically]) => (
            <tr key={name}>
              <th scope="row">
                <code>{name}</code>
              </th>
              <td>{from}</td>
              <td>{typically}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface TokenTableProps {
  caption: string;
  rows: readonly TokenRow[];
  /** How to draw each token's sample. */
  sample: 'width' | 'border' | 'radius';
}

function TokenSample({ token, sample }: Readonly<{ token: string; sample: TokenTableProps['sample'] }>): JSX.Element {
  const style = useMemo(() => {
    const value = `var(${token})`;
    if (sample === 'width') return { width: value };
    if (sample === 'border') return { borderTopWidth: value };
    return { borderRadius: value };
  }, [token, sample]);
  return <span className={styles[sample]} style={style} aria-hidden="true" />;
}

/** A token, its value and a sample drawn with the token itself, so the sample can't drift from the value. */
function TokenTable({ caption, rows, sample }: Readonly<TokenTableProps>): JSX.Element {
  return (
    <div className={styles['scroller']}>
      <table className={styles['table']}>
        <caption className={styles['caption']}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col">Value</th>
            <th scope="col">Sample</th>
            <th scope="col">Notes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([token, value, note]) => (
            <tr key={token}>
              <th scope="row">
                <code>{token}</code>
              </th>
              <td>{value}</td>
              <td>
                <TokenSample token={token} sample={sample} />
              </td>
              <td>{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A breakpoint in use today: its value, how it's written and where. */
type BreakpointRow = readonly [value: string, query: string, where: string];

const breakpointsToday: readonly BreakpointRow[] = [
  ['576px', '(max-width: 575.98px)', 'The B.C. header (shared-ui): its phone layout'],
  [
    '768px',
    '(max-width: 768px)',
    'Most components: home, help, contact and services pages, Details, the console feature flags',
  ],
  ['1024px', '(max-width: 1024px) and (min-width: 1025px)', 'The home and services pages, and the header'],
  ['48rem (768px)', '@container (width < 48rem)', 'DataTable, measured against its own width'],
  ['1100px', 'max-width: 1100px', "The page's content width (root layout), to line up with the header"],
];

function BreakpointsToday(): JSX.Element {
  return (
    <div className={styles['scroller']}>
      <table className={styles['table']}>
        <caption className={styles['caption']}>Breakpoints in the code today</caption>
        <thead>
          <tr>
            <th scope="col">Value</th>
            <th scope="col">Written as</th>
            <th scope="col">Used by</th>
          </tr>
        </thead>
        <tbody>
          {breakpointsToday.map(([value, query, where]) => (
            <tr key={query}>
              <th scope="row">{value}</th>
              <td>
                <code>{query}</code>
              </td>
              <td>{where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LayoutPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="usage" title="Usage">
        <p>
          Spacing, borders and radii come from the BC design tokens (<code>@bcgov/design-tokens</code>), which BCDS
          loads with its styles. Use them as CSS custom properties in a CSS Module, never as raw pixel values. Where no
          token fits, say so in a comment beside the value.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection
        id="margin"
        title="Margins and gaps"
        description="For the space between things: margin and gap. The default is small (8px)."
      >
        <TokenTable caption="Margin tokens" rows={marginRows} sample="width" />
      </DevSection>

      <DevSection
        id="padding"
        title="Padding"
        description="For the space inside a box, between its edge and its content. The default is medium (16px)."
      >
        <TokenTable caption="Padding tokens" rows={paddingRows} sample="width" />
      </DevSection>

      <DevSection id="borders" title="Borders and corners">
        <TokenTable caption="Border width tokens" rows={borderWidthRows} sample="border" />
        <TokenTable caption="Border radius tokens" rows={radiusRows} sample="radius" />
      </DevSection>

      <DevSection id="page-width" title="Page width">
        <p>
          Page content sits in a 1100px column, centred, with <code>--layout-padding-medium</code> on either side. It
          matches the B.C. header&apos;s container, so their edges line up. The root layout sets it: a page doesn&apos;t
          need its own. A full-width band, such as a coloured background, uses <code>cqw</code> units against{' '}
          <code>main</code>, which is an inline-size container.
        </p>
      </DevSection>

      <DevSection id="breakpoints" title="Breakpoints">
        <p>
          The design tokens don&apos;t include breakpoints, and the code has no shared set yet. Each stylesheet writes
          its own values. Most agree on 768px, but 1024px is written two ways, and the header uses 576px.
        </p>
        <BreakpointsToday />

        <h3>The shared set: Bootstrap&apos;s breakpoints</h3>
        <p className={styles['decision']}>
          <strong>Decided: we use the breakpoints from the latest Bootstrap.</strong>
        </p>
        <WorkInProgress description="The code doesn't use these breakpoints yet. Moving it over, starting with the 1024px rules, is next." />
        <SharedBreakpoints />
        <p>
          Define them once, in <code>@repo/design-system</code>, so every app and component uses the same values, and
          write rules mobile first: the narrow layout is the default, and each breakpoint adds to it from that width up.
          Range syntax (<code>width &gt;= 48rem</code>) avoids Bootstrap&apos;s old <code>575.98px</code> trick, and{' '}
          <code>rem</code> lets the breakpoints follow the browser&apos;s text size. One way is{' '}
          <code>@custom-media</code>, which Vite&apos;s CSS tooling can compile.
        </p>
        <p>
          Moving over: 576px and 768px already match <code>sm</code> and <code>md</code>. The 1024px rules move to{' '}
          <code>lg</code> (992px).
        </p>
        <CodeBlock label="Shared breakpoints" code={sharedMediaCode} />

        <h3>Media query or container query?</h3>
        <p>
          Use a media query for the page&apos;s own layout, such as how many columns a page has. Use a container query
          inside a component, so it adapts to the space it&apos;s placed in rather than the window: a DataTable in a
          narrow column moves its pager onto its own line, even on a wide screen.
        </p>
        <CodeBlock label="Container query" code={containerQueryCode} />
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              Margin and padding tokens are in <code>rem</code>, so spacing grows with the text when someone sets a
              larger text size in their browser.
            </li>
            <li>
              Border widths are in <code>px</code>, so lines and focus rings stay crisp and don&apos;t thicken with the
              text.
            </li>
            <li>
              The end-to-end accessibility tests check tab order at six widths, from 375px to 3840px, on the public
              pages.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Content must reflow into one column at 320px wide (WCAG 1.4.10), which is a 1280px window zoomed to 400%,
              with no scrolling sideways except for tables and other content that needs two dimensions.
            </li>
            <li>
              Don&apos;t fix heights on boxes that hold text. Text set larger, or with more line and letter spacing
              (WCAG 1.4.12), must still fit.
            </li>
            <li>Keep the reading and tab order the same at every width: change the layout, not the source order.</li>
            <li>
              Keep click and tap targets at least 24px square (WCAG 2.5.8). There&apos;s no token for it, so note it
              where it&apos;s set.
            </li>
          </>
        }
      />
    </DevPageLayout>
  );
}
