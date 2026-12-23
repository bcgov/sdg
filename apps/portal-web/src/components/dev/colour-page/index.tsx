import { useMemo, type JSX } from 'react';

import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';

import styles from './colour-page.module.css';

const page = devPage('/dev/colour');

/** A colour token, its value in `@bcgov/design-tokens` 5.1.0, and what it's for (with its contrast where it matters). */
type ColourRow = readonly [token: string, value: string, use: string];

const textRows: readonly ColourRow[] = [
  ['--typography-color-primary', '#2d2d2d', 'Body text and headings. 13.8:1 on white.'],
  ['--typography-color-secondary', '#474543', 'Secondary text, such as descriptions. 9.5:1 on white.'],
  ['--typography-color-link', '#255a90', 'Links. 7.1:1 on white.'],
  ['--typography-color-danger', '#ce3e39', 'Error messages. 4.8:1 on white.'],
  ['--typography-color-disabled', '#9f9d9c', 'Disabled controls only. 2.7:1, below the 4.5:1 text minimum.'],
  ['--typography-color-primary-invert', '#ffffff', 'Text on dark backgrounds. 12.6:1 on BC blue.'],
];

const surfaceRows: readonly ColourRow[] = [
  ['--surface-color-primary-default', '#013366', 'BC blue: primary buttons, the header, dark bands.'],
  ['--theme-primary-gold', '#fcba19', 'BC gold: accents only, such as the bar above headings. Never text on white.'],
  ['--surface-color-background-white', '#ffffff', 'The page.'],
  ['--surface-color-background-light-gray', '#faf9f8', 'Panels and alternating sections.'],
  ['--surface-color-background-light-blue', '#f1f8fe', 'Highlighted panels and badges.'],
  ['--surface-color-background-dark-blue', '#053662', 'Dark bands, such as the footer.'],
];

const borderRows: readonly ColourRow[] = [
  ['--surface-color-border-default', '#d8d8d8', 'Dividers and card borders: decoration, not controls.'],
  ['--surface-color-border-medium', '#898785', 'Form field borders. 3.6:1, enough for a control.'],
  ['--surface-color-border-dark', '#353433', 'Form fields on hover.'],
  ['--surface-color-border-active', '#2e5dd7', 'Focus rings. 5.7:1 on white.'],
];

const supportRows: readonly ColourRow[] = [
  ['--support-border-color-info', '#053662', 'Information messages.'],
  ['--support-border-color-success', '#42814a', 'Success messages.'],
  ['--support-border-color-warning', '#f8bb47', 'Warning messages.'],
  ['--support-border-color-danger', '#ce3e39', 'Error messages.'],
];

const usageCode = `/* main.tsx loads the tokens once, with BCDS's styles. */
${importCode(page)}

/* Then, in any CSS Module: */
.notice {
  border-left: var(--layout-border-width-large) solid var(--support-border-color-warning);
  background-color: var(--support-surface-color-warning);
  color: var(--typography-color-primary);
}`;

function Swatch({ token }: Readonly<{ token: string }>): JSX.Element {
  const style = useMemo(() => ({ backgroundColor: `var(${token})` }), [token]);
  return <span className={styles['swatch']} style={style} aria-hidden="true" />;
}

/** Colour tokens with a swatch drawn from the token itself, so the swatch can't drift from the value. */
function ColourTable({ caption, rows }: Readonly<{ caption: string; rows: readonly ColourRow[] }>): JSX.Element {
  return (
    <div className={styles['scroller']}>
      <table className={styles['table']}>
        <caption className={styles['caption']}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Colour</th>
            <th scope="col">Token</th>
            <th scope="col">Value</th>
            <th scope="col">Use</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([token, value, use]) => (
            <tr key={token}>
              <td>
                <Swatch token={token} />
              </td>
              <th scope="row">
                <code>{token}</code>
              </th>
              <td>{value}</td>
              <td>{use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ColourPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="usage" title="Usage">
        <p>
          Every colour comes from the BC design tokens. Pick a token by its purpose (text, surface, border, message),
          not by how it looks: two tokens with the same value today may change separately later. Never use a hex value
          in a component.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection id="text" title="Text">
        <ColourTable caption="Text colour tokens" rows={textRows} />
      </DevSection>

      <DevSection id="surfaces" title="Brand and surfaces">
        <ColourTable caption="Brand and surface colour tokens" rows={surfaceRows} />
      </DevSection>

      <DevSection id="borders" title="Borders and focus">
        <ColourTable caption="Border colour tokens" rows={borderRows} />
      </DevSection>

      <DevSection
        id="messages"
        title="Messages"
        description="Each kind of message has a border colour and a matching light background (--support-surface-color-*)."
      >
        <ColourTable caption="Message colour tokens" rows={supportRows} />
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>The text, link and focus tokens all meet WCAG AA contrast on white and on the light grey panels.</li>
            <li>BCDS components already use the right tokens for each state, so their contrast is handled.</li>
          </>
        }
        whenYouUse={
          <>
            <li>Body text needs 4.5:1 against its background; large text, icons and control borders need 3:1.</li>
            <li>
              Don&apos;t use colour alone to carry meaning: an error also needs text, and a status tag needs its word.
            </li>
            <li>Check contrast again whenever you put text on a coloured or dark background.</li>
          </>
        }
      />
    </DevPageLayout>
  );
}
