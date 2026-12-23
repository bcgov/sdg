import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Tab, TabList, TabPanel, Tabs } from '@repo/design-system/components/tabs';
import { useState, type JSX } from 'react';

import { AccessibilityNotes, type KeyboardRow } from '../accessibility-notes';
import { AnatomyTable, type AnatomyRow } from '../anatomy-table';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
import { WorkInProgress } from '../work-in-progress';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './tabs-page.module.css';

const page = devPage('/dev/tabs');

const tabsRows = [
  ['defaultSelectedKey', 'Key', 'first tab', 'The tab selected at first, when the tabs manage their own state.'],
  ['selectedKey', 'Key', '—', 'The selected tab, when you hold the state (for example, in the URL).'],
  ['onSelectionChange', '(key: Key) => void', '—', 'Called with the new tab’s id when the selection changes.'],
  ['disabledKeys', 'Iterable<Key>', '—', 'Tabs that can’t be selected.'],
  ['className', 'string', '—', 'Added after the tabs’ own class. Each part takes one too.'],
] as const satisfies readonly PropRow[];

const partRows = [
  ['TabList aria-label', 'string', '—', 'Required in practice. Names the row of tabs.'],
  ['Tab id', 'Key', '—', 'Required. Matches the TabPanel with the same id.'],
  ['Tab isDisabled', 'boolean', 'false', 'This tab can’t be selected.'],
  ['TabPanel id', 'Key', '—', 'Required. The tab whose content this is.'],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  {
    id: 'tab-list',
    region: 'Tab list',
    prop: (
      <>
        <code>TabList</code>, with its <code>aria-label</code>
      </>
    ),
  },
  {
    id: 'tab',
    region: 'Tab',
    prop: (
      <>
        <code>Tab</code>: its <code>id</code>, its label as children, and <code>isDisabled</code>
      </>
    ),
  },
  {
    id: 'selected',
    region: 'Selected tab (gold underline)',
    prop: (
      <>
        <code>selectedKey</code> or <code>defaultSelectedKey</code> on <code>Tabs</code>
      </>
    ),
  },
  {
    id: 'panel',
    region: 'Panel',
    prop: (
      <>
        <code>TabPanel</code>, with the <code>id</code> of its tab
      </>
    ),
  },
];

const keyboardRows = [
  ['Tab', 'Moves to the selected tab, then on to its panel.'],
  ['Shift+Tab', 'Moves back the same way.'],
  ['Right arrow', 'Selects the next tab and shows its panel, skipping disabled tabs.'],
  ['Left arrow', 'Selects the previous tab and shows its panel.'],
  ['Home', 'Selects the first tab.'],
  ['End', 'Selects the last tab.'],
] as const satisfies readonly KeyboardRow[];

// #region full-example
function FullExample(): JSX.Element {
  return (
    <Tabs>
      <TabList aria-label="Application">
        <Tab id="overview">Overview</Tab>
        <Tab id="documents">Documents</Tab>
        <Tab id="history">History</Tab>
      </TabList>
      <TabPanel id="overview">
        <p>Submitted 12 November 2026. We&apos;ll contact you within 10 business days.</p>
      </TabPanel>
      <TabPanel id="documents">
        <p>Two documents uploaded.</p>
      </TabPanel>
      <TabPanel id="history">
        <p>No changes since you applied.</p>
      </TabPanel>
    </Tabs>
  );
}
// #endregion full-example

// #region default-selected
function DefaultSelectedExample(): JSX.Element {
  return (
    <Tabs defaultSelectedKey="documents">
      <TabList aria-label="Application, starting on Documents">
        <Tab id="overview">Overview</Tab>
        <Tab id="documents">Documents</Tab>
        <Tab id="history">History</Tab>
      </TabList>
      <TabPanel id="overview">
        <p>Overview content.</p>
      </TabPanel>
      <TabPanel id="documents">
        <p>Selected first, through defaultSelectedKey.</p>
      </TabPanel>
      <TabPanel id="history">
        <p>History content.</p>
      </TabPanel>
    </Tabs>
  );
}
// #endregion default-selected

// #region controlled
function ControlledExample(): JSX.Element {
  const [tab, setTab] = useState<string | number>('overview');
  return (
    <>
      <p>
        Showing: <strong>{String(tab)}</strong>
      </p>
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList aria-label="Application, controlled">
          <Tab id="overview">Overview</Tab>
          <Tab id="history">History</Tab>
        </TabList>
        <TabPanel id="overview">
          <p>The page holds the selected tab in state.</p>
        </TabPanel>
        <TabPanel id="history">
          <p>So it could also come from the URL.</p>
        </TabPanel>
      </Tabs>
    </>
  );
}
// #endregion controlled

// #region disabled
function DisabledExample(): JSX.Element {
  return (
    <Tabs>
      <TabList aria-label="Application, with a disabled tab">
        <Tab id="overview">Overview</Tab>
        <Tab id="decision" isDisabled>
          Decision
        </Tab>
        <Tab id="history">History</Tab>
      </TabList>
      <TabPanel id="overview">
        <p>The Decision tab can&apos;t be selected until there is one.</p>
      </TabPanel>
      <TabPanel id="decision">
        <p>Decision content.</p>
      </TabPanel>
      <TabPanel id="history">
        <p>History content.</p>
      </TabPanel>
    </Tabs>
  );
}
// #endregion disabled

// #region overflow
const manyTabs = ['Overview', 'Applicant', 'Property', 'Documents', 'Payments', 'Messages', 'History'];

function OverflowExample(): JSX.Element {
  return (
    <div className={styles['narrow']}>
      <Tabs>
        <TabList aria-label="Application, many tabs">
          {manyTabs.map((name) => (
            <Tab key={name} id={name}>
              {name}
            </Tab>
          ))}
        </TabList>
        {manyTabs.map((name) => (
          <TabPanel key={name} id={name}>
            <p>{name} content.</p>
          </TabPanel>
        ))}
      </Tabs>
    </div>
  );
}
// #endregion overflow

export function TabsPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} figmaUrl={page.figmaUrl} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          BCDS has no tabs, so these are react-aria&apos;s, styled with BCDS tokens. Use them to switch between views of
          one thing, such as a record&apos;s overview and history. Don&apos;t use them for steps in a process, or to
          move between pages.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="default-selected"
        title="Default selected tab"
        description="The first tab is selected unless defaultSelectedKey names another."
      >
        <ExamplePreview label="Default selected tab" code={extractExample(source, 'default-selected')}>
          <DefaultSelectedExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <p>Tabs is built from parts rather than props.</p>
        <AnatomyTable component="Tabs" caption="Tabs parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="controlled" title="Controlled">
        <p>
          Pass <code>selectedKey</code> and <code>onSelectionChange</code> to hold the selection yourself.
          console-web&apos;s feature flag page does this to keep the tab in the URL, so it survives a reload and can be
          linked to.
        </p>
        <ExamplePreview label="Controlled" code={extractExample(source, 'controlled')}>
          <ControlledExample />
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="disabled"
        title="Disabled tab"
        description="isDisabled on a Tab (or disabledKeys on Tabs) stops it being selected; the arrow keys skip it."
      >
        <WorkInProgress description="A disabled tab doesn't look different yet: Tabs needs a disabled style." />
        <ExamplePreview label="Disabled tab" code={extractExample(source, 'disabled')}>
          <DisabledExample />
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="overflow"
        title="Many tabs"
        description="When the tabs don't fit, the list scrolls sideways rather than wrapping."
      >
        <ExamplePreview label="Many tabs" code={extractExample(source, 'overflow')}>
          <OverflowExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        keyboard={keyboardRows}
        done={
          <>
            <li>
              react-aria gives the parts their roles (<code>tablist</code>, <code>tab</code>, <code>tabpanel</code>) and
              links each tab to its panel, so screen readers say &quot;tab, 2 of 3&quot;.
            </li>
            <li>
              Tab moves into the list and on to the panel; the arrow keys move between tabs, skipping disabled ones.
            </li>
            <li>
              The selected tab is shown by a gold underline, not by colour alone: its text stays the same colour as the
              others. Focused tabs and panels get the BCDS focus ring.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Give every <code>TabList</code> an <code>aria-label</code> that says what the tabs switch between.
            </li>
            <li>
              Give every <code>Tab</code> an <code>id</code> with a matching <code>TabPanel</code>.
            </li>
            <li>Keep tab labels short, plain text: no headings, links or buttons inside a tab.</li>
            <li>
              Only the selected panel is rendered, so don&apos;t hide anything people need to find with the
              browser&apos;s search in another tab.
            </li>
            <li>Start headings inside a panel one level below the heading above the tabs.</li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <p>
          The main props are below. Each part takes the rest of react-aria&apos;s props; see{' '}
          <DesignSystemLink href="https://react-spectrum.adobe.com/react-aria/Tabs.html">
            react-aria&apos;s Tabs docs
          </DesignSystemLink>
          .
        </p>
        <PropTable caption="Tabs props" rows={tabsRows} />
        <PropTable caption="TabList, Tab and TabPanel props" rows={partRows} />
      </DevSection>
    </DevPageLayout>
  );
}
