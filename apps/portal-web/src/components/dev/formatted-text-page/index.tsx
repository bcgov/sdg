import { FormattedText } from '@repo/design-system/components/formatted-text';
import type { JSX } from 'react';

import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

const page = devPage('/dev/formatted-text');

const apiRows = [
  ['text', 'string', '—', 'Plain text. Blank text renders nothing.'],
  ['className', 'string', '—', 'Added to the root element.'],
] as const satisfies readonly PropRow[];

const sections = [
  { id: 'full-example', title: 'Full example' },
  { id: 'usage', title: 'Usage' },
  { id: 'paragraphs', title: 'Paragraphs and line breaks' },
  { id: 'lists', title: 'Lists' },
  { id: 'as-typed', title: 'Everything else, as typed' },
  { id: 'blank', title: 'Blank text' },
  { id: 'api', title: 'API' },
] as const;

/** One example of each thing the text can do. */
function FormattingSections(): JSX.Element {
  return (
    <>
      <DevSection
        id="paragraphs"
        title="Paragraphs and line breaks"
        description="A blank line starts a new paragraph. A single newline is a line break in the same one."
      >
        <ExamplePreview label="Paragraphs and line breaks" code={extractExample(source, 'paragraphs')}>
          {/* #region paragraphs */}
          <FormattedText text={'Mail your form to:\n\nPO Box 1234\nVictoria BC\nV8W 1A1'} />
          {/* #endregion paragraphs */}
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="lists"
        title="Lists"
        description="Consecutive lines beginning with a hyphen and a space. A list needs no blank line around it."
      >
        <ExamplePreview label="Lists" code={extractExample(source, 'lists')}>
          {/* #region lists */}
          <FormattedText text={'You need:\n- photo ID\n- a pen\nWe provide everything else.'} />
          {/* #endregion lists */}
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="as-typed"
        title="Everything else, as typed"
        description="There is no other formatting: HTML and Markdown show as the characters typed."
      >
        <ExamplePreview label="Everything else, as typed" code={extractExample(source, 'as-typed')}>
          {/* #region as-typed */}
          <FormattedText text={'<b>Not bold</b>, **not bold** and <script>not a script</script>'} />
          {/* #endregion as-typed */}
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="blank"
        title="Blank text"
        description="Empty text, or only spaces and newlines, renders nothing, so this example is empty."
      >
        <ExamplePreview label="Blank text" code={extractExample(source, 'blank')}>
          {/* #region blank */}
          <FormattedText text="" />
          {/* #endregion blank */}
        </ExamplePreview>
      </DevSection>
    </>
  );
}

export function FormattedTextPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} sections={sections}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          {/* #region full-example */}
          <FormattedText
            text={
              'You can apply online or in person.\n\nBring these with you:\n\n- your birth certificate\n- photo ID\n- proof of address'
            }
          />
          {/* #endregion full-example */}
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <FormattingSections />

      <DevSection id="api" title="API">
        <PropTable caption="FormattedText props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
