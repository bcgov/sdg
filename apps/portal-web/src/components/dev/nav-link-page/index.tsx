import { NavLink } from '@repo/design-system/components/nav-link';
import { faGear, faHouse, faList, FontAwesomeIcon } from '@repo/design-system/icons';
import { createLink } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Link } from '../../link';
import { AccessibilityNotes, type KeyboardRow } from '../accessibility-notes';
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

import styles from './nav-link-page.module.css';

const page = devPage('/dev/nav-link');

const apiRows = [
  ['href', 'string', '—', 'The destination, when it isn’t wrapped with createLink (which supplies it from to).'],
  ['children', 'ReactNode', '—', 'The link text.'],
  ['iconLeft / iconRight', 'ReactElement', '—', 'An icon before or after the text. Hide it (aria-hidden="true").'],
  ['aria-current', "'page' | …", '—', 'Marks the current item, shown in bold. createLink sets it for you.'],
  ['ariaLabel', 'string', '—', 'An accessible name, for an icon-only link.'],
  ['className', 'string', '—', 'Added after the nav link’s own class.'],
  [
    '…props',
    'LinkProps',
    '—',
    'The rest of the BCDS Link’s props, except isButton, buttonVariant, isUnstyled, danger and size.',
  ],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  { id: 'label', region: 'Label', prop: <code>children</code> },
  {
    id: 'icon',
    region: 'Icon',
    prop: (
      <>
        <code>iconLeft</code> or <code>iconRight</code>, hidden with <code>aria-hidden</code>
      </>
    ),
  },
  {
    id: 'destination',
    region: 'Destination',
    prop: (
      <>
        <code>href</code>, or <code>to</code> through <code>createLink</code>
      </>
    ),
  },
  {
    id: 'current',
    region: 'Current item (bold)',
    prop: <code>aria-current=&quot;page&quot;</code>,
  },
];

const keyboardRows = [
  ['Tab', 'Moves to the next nav link.'],
  ['Shift+Tab', 'Moves to the previous one.'],
  ['Enter', 'Follows the focused link.'],
] as const satisfies readonly KeyboardRow[];

// #region full-example
function FullExample(): JSX.Element {
  return (
    <nav aria-label="Example navigation" className={styles['nav']}>
      <NavLink href="#services">Services</NavLink>
      <NavLink href="#help">Help</NavLink>
      <NavLink href="#contact">Contact us</NavLink>
    </nav>
  );
}
// #endregion full-example

// #region current
function CurrentExample(): JSX.Element {
  return (
    <nav aria-label="Example navigation, with current page" className={styles['nav']}>
      <NavLink href="#services" aria-current="page">
        Services
      </NavLink>
      <NavLink href="#help">Help</NavLink>
      <NavLink href="#contact">Contact us</NavLink>
    </nav>
  );
}
// #endregion current

// #region icons
const homeIcon = <FontAwesomeIcon icon={faHouse} aria-hidden="true" />;
const listIcon = <FontAwesomeIcon icon={faList} aria-hidden="true" />;
const gearIcon = <FontAwesomeIcon icon={faGear} aria-hidden="true" />;

function IconExamples(): JSX.Element {
  return (
    <nav aria-label="Example sidebar">
      <ul className={styles['list']}>
        <li>
          <NavLink href="#home" iconLeft={homeIcon} aria-current="page">
            Home
          </NavLink>
        </li>
        <li>
          <NavLink href="#applications" iconLeft={listIcon}>
            Applications
          </NavLink>
        </li>
        <li>
          <NavLink href="#settings" iconLeft={gearIcon}>
            Settings
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
// #endregion icons

// #region router
// At module level, like the app's own components/link.
const RouterNavLink = createLink(NavLink);

function RouterExample(): JSX.Element {
  return (
    <nav aria-label="Dev pages" className={styles['nav']}>
      <RouterNavLink to="/dev/nav-link">Nav link</RouterNavLink>
      <RouterNavLink to="/dev/link">Link</RouterNavLink>
      <RouterNavLink to="/dev/tabs">Tabs</RouterNavLink>
    </nav>
  );
}
// #endregion router

export function NavLinkPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use <code>NavLink</code> for items in a navigation bar or sidebar, such as console-web&apos;s sidebar. In
          running text and elsewhere, use <Link to="/dev/link">Link</Link>, which is underlined.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="current"
        title="Current page"
        description='aria-current="page" shows the item in bold and tells screen readers it is the page they are on.'
      >
        <ExamplePreview label="Current page" code={extractExample(source, 'current')}>
          <CurrentExample />
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="icons"
        title="With icons"
        description="iconLeft and iconRight add an icon beside the text, as in a sidebar."
      >
        <ExamplePreview label="With icons" code={extractExample(source, 'icons')}>
          <IconExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <p>Hover and focus aren&apos;t props: react-aria sets them.</p>
        <AnatomyTable component="Nav link" caption="Nav link parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="router" title="With the router">
        <p>
          Wrap <code>NavLink</code> with TanStack Router&apos;s <code>createLink</code> for client-side navigation, as
          console-web&apos;s <code>SidebarLink</code> does. The router then sets{' '}
          <code>aria-current=&quot;page&quot;</code> on the link to the current page: here, &quot;Nav link&quot;.
        </p>
        <ExamplePreview label="With the router" code={extractExample(source, 'router')}>
          <RouterExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        keyboard={keyboardRows}
        done={
          <>
            <li>
              It&apos;s a real link (react-aria&apos;s, through the BCDS <code>Link</code>), so it works with the
              keyboard and is announced as a link.
            </li>
            <li>It underlines on hover and has the BCDS focus ring when focused from the keyboard.</li>
            <li>
              The current item is bold, not just a different colour, and is exposed through <code>aria-current</code>.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Put nav links in a <code>&lt;nav&gt;</code> with an <code>aria-label</code> that tells it apart from other
              navigation on the page (&quot;Main&quot;, &quot;Account&quot;). In a vertical list, use{' '}
              <code>&lt;ul&gt;</code> and <code>&lt;li&gt;</code>.
            </li>
            <li>
              Set <code>aria-current=&quot;page&quot;</code> on the current item, or use <code>createLink</code>, which
              sets it.
            </li>
            <li>
              Hide icons (<code>aria-hidden=&quot;true&quot;</code>). An icon-only nav link needs an{' '}
              <code>ariaLabel</code>, and a tooltip helps sighted users.
            </li>
            <li>
              Nav links aren&apos;t underlined until hovered, so use them only where it&apos;s clear they&apos;re
              navigation, never in running text.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="NavLink props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
