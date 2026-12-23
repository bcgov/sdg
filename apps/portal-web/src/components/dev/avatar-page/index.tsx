import { Avatar } from '@repo/design-system/components/avatar';
import type { JSX } from 'react';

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
import samplePhoto from './sample-photo.svg';

import styles from './avatar-page.module.css';

const page = devPage('/dev/avatar');

const apiRows = [
  ['name', 'string', '—', 'Required. The person’s name: the source of the initials and the avatar’s accessible name.'],
  ['src', 'string | null', '—', 'A photo URL. If it’s missing or fails to load, the initials show instead.'],
  ['size', "'small' | 'medium' | 'large'", "'medium'", '32px, 40px or 56px.'],
  [
    'decorative',
    'boolean',
    'false',
    'Hides the avatar from assistive technology. Use it only when the name is shown next to it.',
  ],
  ['className', 'string', '—', 'Added to the root, after the avatar’s own classes.'],
] as const satisfies readonly PropRow[];

const getInitialsRows = [
  [
    'getInitials(name)',
    '(name: string) => string',
    '—',
    'The first letters of the first and last words, uppercased: "Jane Q. Doe" → "JD", "Cher" → "C", blank → "?".',
  ],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  { id: 'photo', region: 'Photo', prop: <code>src</code> },
  {
    id: 'initials',
    region: 'Initials',
    prop: (
      <>
        From <code>name</code>; shown when there&apos;s no <code>src</code> or it fails to load
      </>
    ),
  },
  { id: 'size', region: 'Size (32, 40 or 56px)', prop: <code>size</code> },
  {
    id: 'name',
    region: 'Accessible name',
    prop: (
      <>
        <code>name</code>, or <code>decorative</code> to hide it
      </>
    ),
  },
];

// #region full-example
function FullExample(): JSX.Element {
  return (
    <div className={styles['row']}>
      <Avatar name="Jane Doe" src={samplePhoto} />
      <Avatar name="Jane Doe" />
    </div>
  );
}
// #endregion full-example

// #region sizes
function SizeExamples(): JSX.Element {
  return (
    <div className={styles['row']}>
      <Avatar name="Jane Doe" size="small" />
      <Avatar name="Jane Doe" size="medium" />
      <Avatar name="Jane Doe" size="large" />
      <Avatar name="Jane Doe" src={samplePhoto} size="small" />
      <Avatar name="Jane Doe" src={samplePhoto} size="medium" />
      <Avatar name="Jane Doe" src={samplePhoto} size="large" />
    </div>
  );
}
// #endregion sizes

// #region photo-and-initials
function PhotoAndInitialsExamples(): JSX.Element {
  return (
    <div className={styles['row']}>
      <Avatar name="Jane Doe" src={samplePhoto} />
      <Avatar name="Jane Doe" src="/does-not-exist.png" />
      <Avatar name="Jane Q. Doe" />
      <Avatar name="Cher" />
      <Avatar name="" />
    </div>
  );
}
// #endregion photo-and-initials

// #region decorative
function DecorativeExample(): JSX.Element {
  return (
    <span className={styles['identity']}>
      <Avatar name="Jane Doe" size="small" decorative />
      <span>Jane Doe</span>
    </span>
  );
}
// #endregion decorative

export function AvatarPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          Use <code>Avatar</code> to stand for a signed-in person, such as in an account menu. It isn&apos;t
          interactive: put it inside a button or link when it should do something.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <AnatomyTable component="Avatar" caption="Avatar parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="sizes" title="Sizes" description="small is 32px, medium (the default) 40px, large 56px.">
        <ExamplePreview label="Sizes" code={extractExample(source, 'sizes')}>
          <SizeExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection id="photo-and-initials" title="Photo and initials">
        <p>
          With a <code>src</code>, the avatar shows the photo, cropped to a circle. Without one, or when the photo fails
          to load (the second example), it shows the initials from <code>getInitials</code>: the first letters of the
          first and last words, or <code>?</code> for a blank name.
        </p>
        <ExamplePreview label="Photo and initials" code={extractExample(source, 'photo-and-initials')}>
          <PhotoAndInitialsExamples />
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="decorative"
        title="Decorative"
        description="When the name is shown next to the avatar, mark it decorative so the name isn't read twice."
      >
        <ExamplePreview label="Decorative" code={extractExample(source, 'decorative')}>
          <DecorativeExample />
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              A photo&apos;s <code>alt</code> text is the name. With initials, the avatar is an image (
              <code>role=&quot;img&quot;</code>) named by the full name, and the letters themselves are hidden, so
              screen readers say &quot;Jane Doe&quot;, not &quot;J D&quot;.
            </li>
            <li>
              <code>decorative</code> hides the avatar completely (<code>aria-hidden</code>, empty <code>alt</code>).
            </li>
            <li>The initials are white on B.C. blue, from BCDS tokens, which meets contrast requirements.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Pass the person&apos;s real, full name: it&apos;s what screen readers hear. Don&apos;t pass a username or
              email address.
            </li>
            <li>
              Set <code>decorative</code> when the name is visible right next to the avatar, and only then. An avatar on
              its own needs its name.
            </li>
            <li>
              In an icon-only button (such as an account menu trigger), make the avatar decorative and name the button
              instead, e.g. <code>aria-label=&quot;Account menu for Jane Doe&quot;</code>.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="Avatar props" rows={apiRows} />
        <PropTable caption="Helpers" rows={getInitialsRows} />
      </DevSection>
    </DevPageLayout>
  );
}
