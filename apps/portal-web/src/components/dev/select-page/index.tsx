import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Select } from '@repo/design-system/components/select';
import type { JSX } from 'react';

import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './select-page.module.css';

const page = devPage('/dev/select');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/';

const KEYBOARD = [
  ['Space', 'Opens the list.'],
  ['Arrow keys', 'Move through the options.'],
  ['Enter', 'Chooses the focused option and closes the list.'],
  ['Escape', 'Closes the list without changing the choice.'],
] as const;

// #region full-example
const regions = [
  { id: 'cariboo', label: 'Cariboo' },
  { id: 'kootenay', label: 'Kootenay' },
  { id: 'lower-mainland', label: 'Lower Mainland' },
  { id: 'north-coast', label: 'North Coast' },
  { id: 'northeast', label: 'Northeast' },
  { id: 'thompson-okanagan', label: 'Thompson-Okanagan' },
  { id: 'vancouver-island', label: 'Vancouver Island' },
];

function RegionSelect(): JSX.Element {
  return (
    <div className={styles['field']}>
      <Select label="Region" description="Where you live or work." placeholder="Choose a region" items={regions} />
    </div>
  );
}
// #endregion full-example

export function SelectPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <RegionSelect />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Pass the options as <code>items</code>, each with an <code>id</code> and a <code>label</code>, or group them
          with <code>sections</code>. Use a select for more than about six options. For fewer, radios show every choice
          at once and take one click.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <AccessibilityNotes
        keyboard={KEYBOARD}
        done={
          <>
            <li>The label, description and error message are linked to the field and read out with it.</li>
            <li>The list is announced as a list box, with the number of options and the one that&apos;s chosen.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Always give it a <code>label</code>. The <code>placeholder</code> isn&apos;t a label: it disappears once
              something is chosen.
            </li>
            <li>Sort the options in an order people expect: alphabetical, or by how often they&apos;re chosen.</li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Select as BCDS ships it. For its full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS React components</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
