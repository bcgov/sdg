import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Radio, RadioGroup } from '@repo/design-system/components/radio';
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

const page = devPage('/dev/radio');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/';

const KEYBOARD = [
  ['Tab', 'Moves into the group, to the selected option (or the first), then out of it.'],
  ['Arrow keys', 'Move between the options and select them.'],
  ['Space', 'Selects the focused option.'],
] as const;

// #region full-example
function ContactMethod(): JSX.Element {
  return (
    <RadioGroup label="How should we contact you?" defaultValue="email">
      <Radio value="email">Email</Radio>
      <Radio value="text">Text message</Radio>
      <Radio value="mail">Mail</Radio>
    </RadioGroup>
  );
}
// #endregion full-example

// #region descriptions
function ServiceType(): JSX.Element {
  return (
    <RadioGroup label="Service type" description="Choose the kind of service you're looking for.">
      <Radio value="service" description="Apply for, renew or manage something.">
        Service
      </Radio>
      <Radio value="platform" description="A website or app run by the B.C. government.">
        Platform
      </Radio>
    </RadioGroup>
  );
}
// #endregion descriptions

export function RadioPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <ContactMethod />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use radios for two to about six options where only one can be chosen, and every option should be visible. For
          more options, use a <code>Select</code>. For a single on or off choice, use a checkbox or a switch.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="descriptions"
        title="With descriptions"
        description="A group description explains the question; an option description explains that option."
      >
        <ExamplePreview label="With descriptions" code={extractExample(source, 'descriptions')}>
          <ServiceType />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        keyboard={KEYBOARD}
        done={
          <>
            <li>The group is announced with its label, and each option with its position (&quot;1 of 3&quot;).</li>
            <li>Descriptions and error messages are linked to the group, so they&apos;re read out with it.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Always give the group a <code>label</code>, phrased as the question being asked.
            </li>
            <li>Keep option labels short; put any detail in the option&apos;s description.</li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Radio as BCDS ships it. For its full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS React components</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
