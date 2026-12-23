import { useMemo, type JSX } from 'react';

import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';

import styles from './typography-page.module.css';

const page = devPage('/dev/typography');

/** A type style token, its size and line height in `@bcgov/design-tokens` 5.1.0, and what it's for. */
type TypeRow = readonly [token: string, size: string, use: string];

const typeRows: readonly TypeRow[] = [
  ['--typography-bold-display', '48px', 'Extra-large display text. Not for headings.'],
  ['--typography-bold-h1', '36px / 54px', 'The page title: one h1 per page.'],
  ['--typography-bold-h2', '32px / 48px', 'Main sections.'],
  ['--typography-bold-h3', '28px / 48px', 'Sub-sections.'],
  ['--typography-bold-h4', '24px / 36px', 'Smaller headings.'],
  ['--typography-bold-h5', '20px / 34px', 'Small headings, such as in cards and panels.'],
  ['--typography-bold-h6', '18px / 31px', 'The smallest heading.'],
  ['--typography-regular-large-body', '18px / 31px', 'Introductions and lead paragraphs.'],
  ['--typography-regular-body', '16px / 27px', 'Body text: the default.'],
  ['--typography-regular-small-body', '14px / 21px', 'Descriptions and secondary text.'],
  ['--typography-regular-label', '12px / 18px', 'Labels and captions. Use sparingly.'],
];

const usageCode = `/* main.tsx loads BC Sans and the tokens. */
import '@repo/design-system/fonts.css';
${importCode(page)}

/* Each type token sets the weight, size, line height and family at once: */
.intro {
  font: var(--typography-regular-large-body);
  color: var(--typography-color-secondary);
}`;

function Sample({ token }: Readonly<{ token: string }>): JSX.Element {
  const style = useMemo(() => ({ font: `var(${token})` }), [token]);
  return (
    <span className={styles['sample']} style={style}>
      Apply for a service
    </span>
  );
}

export function TypographyPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="usage" title="Usage">
        <p>
          Text is set in BC Sans, the Province&apos;s typeface, loaded from <code>@repo/design-system/fonts.css</code>.
          Each type token is a complete style: use it with the <code>font</code> property rather than setting the size,
          weight and line height separately. For headings, prefer the BCDS <code>Heading</code> component, which applies
          them for you.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection
        id="scale"
        title="Type scale"
        description="Each sample is set with its own token. Regular and italic versions exist for most sizes too (--typography-regular-*, --typography-italic-*)."
      >
        <div className={styles['scroller']}>
          <table className={styles['table']}>
            <caption className={styles['caption']}>Type style tokens</caption>
            <thead>
              <tr>
                <th scope="col">Sample</th>
                <th scope="col">Token</th>
                <th scope="col">Size / line height</th>
                <th scope="col">Use</th>
              </tr>
            </thead>
            <tbody>
              {typeRows.map(([token, size, use]) => (
                <tr key={token}>
                  <td>
                    <Sample token={token} />
                  </td>
                  <th scope="row">
                    <code>{token}</code>
                  </th>
                  <td>{size}</td>
                  <td>{use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>Sizes are in rem, so text grows when someone sets a larger text size in their browser.</li>
            <li>Line heights are generous enough to meet WCAG&apos;s text spacing guidance.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Choose the heading level for the page&apos;s structure, not for its size: levels go in order, with no
              gaps, and there&apos;s one h1.
            </li>
            <li>Don&apos;t fake headings with bold text: screen reader users navigate by them.</li>
            <li>Keep lines to about 70 characters, and avoid long runs of italic or all-capitals text.</li>
          </>
        }
      />
    </DevPageLayout>
  );
}
