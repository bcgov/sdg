import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { TagGroup, TagList, type TagProps } from '@repo/design-system/components/tag';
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

const page = devPage('/dev/tag');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/';

// #region full-example
const statusTags: TagProps[] = [
  { id: 'online', textValue: 'Online', color: 'blue', size: 'xsmall', tagStyle: 'rectangular' },
  { id: 'in-person', textValue: 'In person', color: 'gray', size: 'xsmall', tagStyle: 'rectangular' },
];

function ServiceTags(): JSX.Element {
  return (
    <TagGroup aria-label="How to access this service">
      <TagList items={statusTags} />
    </TagGroup>
  );
}
// #endregion full-example

// #region colours
const colourTags: TagProps[] = (['bc-blue', 'bc-gold', 'blue', 'dark', 'gray', 'green', 'red', 'yellow'] as const).map(
  (color) => ({ id: color, textValue: color, color, size: 'small', tagStyle: 'rectangular' }),
);

function ColourTags(): JSX.Element {
  return (
    <TagGroup aria-label="Tag colours">
      <TagList items={colourTags} />
    </TagGroup>
  );
}
// #endregion colours

export function TagPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <ServiceTags />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Tags go in a <code>TagGroup</code>, which names the set, with the tags passed to a <code>TagList</code> as{' '}
          <code>items</code>. A tag can carry an <code>icon</code>: see the <Link to="/dev/icon">Icons page</Link>.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="colours"
        title="Colours"
        description="Use one colour per meaning, and the same meaning for that colour across the app."
      >
        <ExamplePreview label="Colours" code={extractExample(source, 'colours')}>
          <ColourTags />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>The group is a labelled list, so screen readers announce how many tags it holds.</li>
            <li>Every colour keeps its text readable against its background.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Name the group (<code>aria-label</code> or <code>label</code>) for what the tags describe.
            </li>
            <li>Don&apos;t rely on colour alone: the tag&apos;s text should say what it means.</li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Tag as BCDS ships it. For its full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS React components</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
