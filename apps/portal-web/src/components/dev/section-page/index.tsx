import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Section } from '@repo/design-system/components/section';
import { faChevronRight, FontAwesomeIcon } from '@repo/design-system/icons';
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

import styles from './section-page.module.css';

const page = devPage('/dev/section');

const apiRows = [
  [
    'title',
    'string',
    '—',
    'The section’s h2, which also names the <section>. Adds the gold accent bar above it. Always an h2.',
  ],
  [
    'description',
    'ReactNode',
    '—',
    'A paragraph under the title, in secondary text colour at 18px. Inline content only, since it renders inside a <p>.',
  ],
  ['children', 'ReactNode', '—', 'The content below the heading block. Each child is spaced 24px from the next.'],
  ['className', 'string', '—', 'Added to the <section>, after the section’s own class.'],
] as const satisfies readonly PropRow[];

const chevron = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;

const anatomyRows: readonly AnatomyRow[] = [
  {
    id: 'bar',
    region: 'Accent bar',
    prop: (
      <>
        Shown with <code>title</code>
      </>
    ),
  },
  {
    id: 'title',
    region: 'Heading',
    prop: (
      <>
        <code>title</code>, as an <code>h2</code>
      </>
    ),
  },
  { id: 'description', region: 'Description', prop: <code>description</code> },
  { id: 'content', region: 'Content', prop: <code>children</code> },
];

// #region full-example
function FullExample(): JSX.Element {
  return (
    <Section title="Find a service" description="Choose from popular options or browse the full list.">
      <p>Services you use often will appear here.</p>
      <div>
        <Link to="/services" isButton buttonVariant="secondary" iconRight={chevron}>
          Browse all services
        </Link>
      </div>
    </Section>
  );
}
// #endregion full-example

// #region content
function ContentExamples(): JSX.Element {
  return (
    <>
      <Section title="Title, description and content" description="The heading block sits above the content.">
        <p>Content goes here.</p>
      </Section>
      <Section title="Title only">
        <p>The accent bar comes with the title.</p>
      </Section>
      <Section description="A description without a title: no bar, no heading, and the section isn't named.">
        <p>Content goes here.</p>
      </Section>
      <Section
        title="Heading block only"
        description={
          <>
            No children. The description can hold inline content, such as{' '}
            <DesignSystemLink href="https://www2.gov.bc.ca/">a link</DesignSystemLink>.
          </>
        }
      />
    </>
  );
}
// #endregion content

// #region spacing
function SpacingExample(): JSX.Element {
  return (
    <Section title="Data & Privacy" description="Each child is 24px from the next.">
      <p>The section drops its children's own margins and spaces them with a 24px gap instead.</p>
      <p>So two paragraphs in a row are 24px apart, the same as the gap under the description.</p>
      <div className={styles['tight']}>
        <p>For closer spacing, wrap the children in a container of your own.</p>
        <p>These two paragraphs are in one, 8px apart.</p>
      </div>
    </Section>
  );
}
// #endregion spacing

// #region class-name
function ClassNameExample(): JSX.Element {
  return (
    <Section
      className={styles['band']}
      title="Do more with a BC Services Card Account"
      description="className goes on the <section>, here adding a background and padding."
    >
      <p>Use it for layout and backgrounds, not to restyle the title or description.</p>
    </Section>
  );
}
// #endregion class-name

export function SectionPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use <code>Section</code> for each top-level part of a page, directly under the page&apos;s <code>h1</code>.
          Its title is always an <code>h2</code>, so don&apos;t nest one section inside another: use a heading of your
          own (<code>h3</code>) for parts within a section.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="content"
        title="Content"
        description="Every prop is optional. The heading block renders only when there's a title or description, and the bar only with a title."
      >
        <ExamplePreview label="Content" code={extractExample(source, 'content')}>
          <div className={styles['rows']}>
            <ContentExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <AnatomyTable component="Section" caption="Section parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="spacing" title="Spacing">
        <p>
          The section owns its spacing: 4px between the title and description, 24px between the heading block and the
          content, and 24px between each child. It removes the margins of its direct children, so a{' '}
          <code>&lt;p&gt;</code> or heading placed in it won&apos;t add space of its own.
        </p>
        <ExamplePreview label="Spacing" code={extractExample(source, 'spacing')}>
          <SpacingExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="class-name" title="Custom styling">
        <p>
          The section has no background, border or padding. Add them with <code>className</code>, as the home
          page&apos;s account band does.
        </p>
        <ExamplePreview label="Custom styling" code={extractExample(source, 'class-name')}>
          <ClassNameExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              With a title, the section is a <code>&lt;section&gt;</code> named by its <code>h2</code>, so it&apos;s a
              region landmark screen-reader users can jump to.
            </li>
            <li>
              Without a title it has no name, so it isn&apos;t a landmark. That keeps unnamed sections out of the
              landmarks list.
            </li>
            <li>The gold accent bar is decorative and hidden from assistive technology.</li>
            <li>Text colours come from BCDS tokens, which meet contrast requirements on a white background.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Put sections directly under the page&apos;s <code>h1</code>. The title is always an <code>h2</code>, so a
              section nested in another section, or placed under an <code>h2</code> of your own, breaks the heading
              outline.
            </li>
            <li>
              Give each section a title unless it really is unlabelled content. The title is what screen-reader users
              hear when they move into the region and see in the landmarks list.
            </li>
            <li>Keep titles distinct across the page, so the regions can be told apart.</li>
            <li>
              Headings inside the content start at <code>h3</code>, without skipping levels.
            </li>
            <li>
              Keep the description to a sentence or two of supporting text; it isn&apos;t part of the region&apos;s
              name.
            </li>
            <li>
              If you change the background through <code>className</code>, check the title and description still meet
              contrast on it.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="Section props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
