import { Button } from '@repo/design-system/components/button';
import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Tooltip, TooltipTrigger } from '@repo/design-system/components/tooltip';
import { faFilter, FontAwesomeIcon } from '@repo/design-system/icons';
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

const page = devPage('/dev/tooltip');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/';

const KEYBOARD = [
  ['Tab', 'Focusing the button shows its tooltip.'],
  ['Escape', 'Hides the tooltip.'],
] as const;

// #region full-example
const toolsIcon = <FontAwesomeIcon icon={faFilter} aria-hidden="true" />;

function SearchToolsButton(): JSX.Element {
  return (
    <TooltipTrigger delay={300}>
      <Button variant="secondary" isIconButton aria-label="Search tools">
        {toolsIcon}
      </Button>
      <Tooltip placement="top">Search tools</Tooltip>
    </TooltipTrigger>
  );
}
// #endregion full-example

export function TooltipPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <SearchToolsButton />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Put the control and its <code>Tooltip</code> inside a <code>TooltipTrigger</code>. The main use is naming an
          icon-only button for sighted users, as the Services page does for its search tools.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection id="when" title="When to use it">
        <ul>
          <li>
            To show the name of an icon-only button. Use the same text as its <code>aria-label</code>.
          </li>
          <li>
            Not for information people need: a tooltip is easy to miss and hard to reach on touch screens. Put it on the
            page instead.
          </li>
          <li>Not on links or plain text, and never with links or buttons inside it.</li>
        </ul>
      </DevSection>

      <AccessibilityNotes
        keyboard={KEYBOARD}
        done={
          <>
            <li>It appears on keyboard focus as well as on hover, and Escape hides it.</li>
            <li>It stays open while the pointer is over it, so it can be read when zoomed in.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Still give the button an <code>aria-label</code>: the tooltip shows the name, but doesn&apos;t replace it.
            </li>
            <li>Keep it to a few words.</li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Tooltip as BCDS ships it. For its full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS React components</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
