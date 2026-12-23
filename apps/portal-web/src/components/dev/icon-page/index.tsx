import { Button } from '@repo/design-system/components/button';
import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { TagGroup, TagList, type TagProps } from '@repo/design-system/components/tag';
import { TextField } from '@repo/design-system/components/text-field';
import {
  faArrowRightToBracket,
  faArrowUpRightFromSquare,
  faChevronRight,
  faCircleInfo,
  faMagnifyingGlass,
  FontAwesomeIcon,
  regular,
} from '@repo/design-system/icons';
import type { JSX } from 'react';

import logoSquareBc from '../../help-page/logo-square-bc.svg';
import { Link } from '../../link';
import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './icon-page.module.css';

const page = devPage('/dev/icon');

const usageCode = `import { faChevronRight, FontAwesomeIcon, regular } from '@repo/design-system/icons';

const NEXT_ICON = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;
const SAVE_ICON = <FontAwesomeIcon icon={regular.faStar} aria-hidden="true" />;`;

// #region buttons
const saveIcon = <FontAwesomeIcon icon={regular.faStar} aria-hidden="true" />;
const nextIcon = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;

function ButtonExamples(): JSX.Element {
  return (
    <div className={styles['row']}>
      <Button variant="secondary">Save {saveIcon}</Button>
      <Button variant="tertiary" isIconButton aria-label="Next page">
        {nextIcon}
      </Button>
      {/* The favourite button: BCDS's small icon button is 32px square. */}
      <Button variant="tertiary" size="small" isIconButton aria-label="Add to favourites">
        {saveIcon}
      </Button>
    </div>
  );
}
// #endregion buttons

// #region links
const chevronIcon = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;
const loginIcon = <FontAwesomeIcon icon={faArrowRightToBracket} aria-hidden="true" />;
const externalIcon = <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden="true" />;

function LinkExamples(): JSX.Element {
  return (
    <div className={styles['row']}>
      <Link to="/services" iconRight={chevronIcon}>
        View all services
      </Link>
      <Link to="/services" isButton buttonVariant="primary" iconLeft={loginIcon}>
        Log in
      </Link>
      <DesignSystemLink
        href="https://www2.gov.bc.ca/"
        target="_blank"
        rel="noopener noreferrer"
        ariaLabel="Visit gov.bc.ca (opens in a new tab)"
        iconRight={externalIcon}
      >
        Visit gov.bc.ca
      </DesignSystemLink>
    </div>
  );
}
// #endregion links

// #region tags
const platformTags: TagProps[] = [
  {
    id: 'platform',
    textValue: 'Platform',
    color: 'blue',
    size: 'xsmall',
    tagStyle: 'rectangular',
    icon: <img src={logoSquareBc} alt="" width={16} height={16} />,
  },
];

function TagExamples(): JSX.Element {
  return (
    <TagGroup aria-label="Service type">
      <TagList items={platformTags} />
    </TagGroup>
  );
}
// #endregion tags

// #region text-fields
const searchIcon = <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden="true" />;

function TextFieldExamples(): JSX.Element {
  return <TextField label="Search services" iconLeft={searchIcon} />;
}
// #endregion text-fields

// #region inline
const infoIcon = <FontAwesomeIcon icon={faCircleInfo} aria-hidden="true" />;

function InlineExample(): JSX.Element {
  return <p>Look for the {infoIcon} symbol next to a service for more about it.</p>;
}
// #endregion inline

export function IconPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="usage" title="Usage">
        <p>
          Icons are Font Awesome&apos;s free set, from <code>@repo/design-system/icons</code>: solid icons by name (
          <code>faChevronRight</code>), regular ones under <code>regular</code> (<code>regular.faStar</code>). Pass a{' '}
          <code>FontAwesomeIcon</code> with <code>aria-hidden=&quot;true&quot;</code> and don&apos;t size it: the
          component or text around it sizes it. Name the control itself (its label or <code>aria-label</code>), not the
          icon.
        </p>
        <p>
          For an icon or logo that stands on its own beside content, in a 40px space or on a circle, use{' '}
          <Link to="/dev/badge">Badge</Link> instead.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection id="buttons" title="Buttons">
        <p>
          Put the icon in the button&apos;s children. An icon-only button (<code>isIconButton</code>) needs an{' '}
          <code>aria-label</code>; at <code>size=&quot;small&quot;</code> it&apos;s 32px square, as for the favourite
          button.
        </p>
        <ExamplePreview label="Buttons" code={extractExample(source, 'buttons')}>
          <ButtonExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection id="links" title="Links">
        <p>
          Use <code>iconLeft</code> or <code>iconRight</code>. A link that opens a new tab gets the external-link icon
          and says so in its <code>ariaLabel</code>.
        </p>
        <ExamplePreview label="Links" code={extractExample(source, 'links')}>
          <LinkExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection id="tags" title="Tags">
        <p>
          Use the tag&apos;s <code>icon</code>. Its icon space is 16px.
        </p>
        <ExamplePreview label="Tags" code={extractExample(source, 'tags')}>
          <TagExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection id="text-fields" title="Text fields" description="Use iconLeft or iconRight.">
        <ExamplePreview label="Text fields" code={extractExample(source, 'text-fields')}>
          <TextFieldExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="inline"
        title="Inline in text"
        description="An icon in running text takes the text's size and colour."
      >
        <ExamplePreview label="Inline in text" code={extractExample(source, 'inline')}>
          <InlineExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              <code>FontAwesomeIcon</code> renders an SVG hidden from screen readers unless it&apos;s given a{' '}
              <code>title</code>.
            </li>
            <li>
              Icons take the colour of the text or control around them, so they keep its contrast, and BCDS sizes them
              to match.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Treat icons as decoration next to text that says the same thing, and hide them (
              <code>aria-hidden=&quot;true&quot;</code>).
            </li>
            <li>
              Name an icon-only control itself: <code>aria-label</code> on the button or link, not a title on the icon.
            </li>
            <li>
              When an icon in running text carries meaning on its own, give it a text alternative. The &quot;Inline in
              text&quot; example above is read as &quot;Look for the symbol&quot;, with nothing in between: give the
              icon a <code>title</code> (such as &quot;Information&quot;), or put the word in the text.
            </li>
            <li>
              A meaningful icon needs 3:1 contrast against its background. Changing an icon&apos;s colour away from the
              text&apos;s can break that.
            </li>
            <li>
              Use an icon the way people expect it (a magnifying glass for search, a cross to clear or close), and use
              each icon for one meaning across the app.
            </li>
            <li>
              Logos passed as images, such as the tag&apos;s, take <code>alt=&quot;&quot;</code> when the text beside
              them names the same thing.
            </li>
          </>
        }
      />
    </DevPageLayout>
  );
}
