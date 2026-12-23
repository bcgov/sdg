import { Details, type DetailsItem } from '@repo/design-system/components/details';
import { Heading } from '@repo/design-system/components/heading';
import type { JSX } from 'react';

import { Link } from '../../link';
import { AccessibilityNotes } from '../accessibility-notes';
import { AnatomyTable, type AnatomyRow } from '../anatomy-table';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './details-page.module.css';

const page = devPage('/dev/details');

const apiRows = [
  ['items', 'readonly DetailsItem[]', '—', 'Required. One row each, in order.'],
  ['bordered', 'boolean', 'false', 'Draws a border round the list and a divider between rows.'],
  ['aria-label', 'string', '—', 'Names the list, when there’s no heading right before it that does.'],
  ['className', 'string', '—', 'Added to the <dl>, after its own classes.'],
] as const satisfies readonly PropRow[];

const itemRows = [
  ['id', 'string', '—', 'Required. A stable key for the row.'],
  ['label', 'ReactNode', '—', 'Required. The term, in the row’s <dt>, in bold.'],
  ['value', 'ReactNode', '—', 'Required. The value, in the first <dd>.'],
  [
    'extra',
    'ReactNode',
    '—',
    'Optional. Supplementary content such as a link, in a second <dd> aligned to the end of the row.',
  ],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  {
    id: 'row',
    region: 'Row',
    prop: (
      <>
        One of <code>items</code>, with its <code>id</code>
      </>
    ),
  },
  { id: 'label', region: 'Label', prop: <code>label</code> },
  { id: 'value', region: 'Value', prop: <code>value</code> },
  { id: 'extra', region: 'Extra (third column)', prop: <code>extra</code> },
  { id: 'border', region: 'Border and dividers', prop: <code>bordered</code> },
  {
    id: 'name',
    region: 'Name',
    prop: (
      <>
        A heading before the list, or <code>aria-label</code>
      </>
    ),
  },
];

// #region full-example
const profileItems: DetailsItem[] = [
  { id: 'name', label: 'Full name', value: 'Jane Q. Doe' },
  { id: 'birthdate', label: 'Date of birth', value: 'March 4, 1985' },
  {
    id: 'address',
    label: 'Address',
    value: '123 Main Street, Victoria BC V8W 1A1',
    extra: <Link to="/help">How to change your address</Link>,
  },
];

function FullExample(): JSX.Element {
  return (
    <>
      <Heading level={3}>Personal information</Heading>
      <Details items={profileItems} bordered />
    </>
  );
}
// #endregion full-example

// #region border
const contactItems: DetailsItem[] = [
  { id: 'email', label: 'Email', value: 'jane.doe@example.com' },
  { id: 'phone', label: 'Phone number', value: 'Not provided' },
];

function BorderExamples(): JSX.Element {
  return (
    <>
      <Details items={contactItems} aria-label="Contact details" />
      <Details items={contactItems} aria-label="Contact details, bordered" bordered />
    </>
  );
}
// #endregion border

// #region extra
const extraItems: DetailsItem[] = [
  { id: 'email', label: 'Email', value: 'jane.doe@example.com', extra: <Link to="/help">Change email</Link> },
  { id: 'phone', label: 'Phone number', value: '250 555 0100' },
  { id: 'language', label: 'Language', value: 'English', extra: 'Set by your BC Services Card' },
];

function ExtraExample(): JSX.Element {
  return <Details items={extraItems} aria-label="Preferences" bordered />;
}
// #endregion extra

export function DetailsPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use <code>Details</code> for read-only facts about one thing, each a label and a value, such as the profile on
          the settings page. For many records with the same fields, use a <Link to="/dev/data-table">data table</Link>{' '}
          instead.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="border"
        title="Border"
        description="No border by default. bordered adds one round the list and a divider between rows."
      >
        <ExamplePreview label="Border" code={extractExample(source, 'border')}>
          <div className={styles['rows']}>
            <BorderExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <AnatomyTable component="Details" caption="Details parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="extra" title="Extra column">
        <p>
          <code>extra</code> adds a third column at the end of the row, usually a link to change the value. A row
          without it leaves the column empty, so the values still line up.
        </p>
        <ExamplePreview label="Extra column" code={extractExample(source, 'extra')}>
          <ExtraExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="narrow" title="Narrow screens">
        <p>
          Below 768px wide, each row stacks into one column: label, value, then extra. The breakpoint follows the
          viewport, not the list&apos;s own width, so narrow the window to see it.
        </p>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              It&apos;s a description list (<code>&lt;dl&gt;</code>), each label a <code>&lt;dt&gt;</code> and each
              value and extra a <code>&lt;dd&gt;</code>, so screen readers can pair them up.
            </li>
            <li>The columns stack on narrow screens rather than scrolling sideways.</li>
            <li>
              Long values wrap anywhere instead of overflowing, so an email address can&apos;t push the page wide.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Put a heading right before the list that says what it&apos;s about, or give it an <code>aria-label</code>.
            </li>
            <li>
              Make <code>extra</code> links make sense out of context: &quot;Change email&quot;, not &quot;Change&quot;.
              Screen-reader users often list a page&apos;s links on their own.
            </li>
            <li>
              Say when a value is missing (&quot;Not provided&quot;) rather than leaving it empty, which screen readers
              read as nothing.
            </li>
            <li>
              Don&apos;t use it for things people compare across rows, such as several applications: that&apos;s a
              table.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="Details props" rows={apiRows} />
        <PropTable caption="DetailsItem" rows={itemRows} />
      </DevSection>
    </DevPageLayout>
  );
}
