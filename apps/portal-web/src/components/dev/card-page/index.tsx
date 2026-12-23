import { Badge } from '@repo/design-system/components/badge';
import { Button } from '@repo/design-system/components/button';
import { Card } from '@repo/design-system/components/card';
import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { faFileLines, faHouse, faIdCard } from '@repo/design-system/icons';
import type { JSX } from 'react';

import { Link } from '../../link';
import { AccessibilityNotes, type KeyboardRow } from '../accessibility-notes';
import { AnatomyTable, type AnatomyRow } from '../anatomy-table';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { DoDont } from '../do-dont';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
import { WorkInProgress } from '../work-in-progress';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';
import sampleImage from './sample-image.svg';

import styles from './card-page.module.css';

const page = devPage('/dev/card');

const apiRows = [
  ['title', 'string', '—', 'Required. The title text; it also names the article.'],
  [
    'titleElement',
    "'p' | 'h2' | 'h3' | 'h4'",
    "'p'",
    'The title’s element. Choose a heading level to fit the card into the page outline; it doesn’t change the size.',
  ],
  ['titleSize', "'medium' | 'large'", "'medium'", 'medium is 16px (body text), large is 20px; both bold.'],
  ['description', 'string', '—', 'A short summary under the title, in secondary text colour.'],
  [
    'clampDescription',
    'boolean',
    'false',
    'Cuts the description off after 3 lines. When it’s cut off, an info button after it opens the full text in a popover.',
  ],
  [
    'badge',
    'ReactElement<BadgeProps>',
    '—',
    'A <Badge>, which sets its own size, colour and accessibility (decorative unless given a title).',
  ],
  [
    'linkElement',
    'ReactElement',
    '—',
    'A link without children: the app’s <Link to="…" /> for internal links, the design-system <Link href="…" /> for external ones. It makes the title a link, followed by a chevron that nudges right on hover.',
  ],
  [
    'buttons',
    'ReactNode',
    '—',
    'Actions at the bottom: buttons, or links styled as buttons (isButton). Pass them small (size="small"): the card doesn’t resize them.',
  ],
  ['children', 'ReactNode', '—', 'Body content, between the description and the buttons.'],
  [
    'imageSrc',
    'string',
    '—',
    'The address of an image between the title and the description, filling the card’s width. Vertical cards only.',
  ],
  [
    'imageAlt',
    'string',
    "''",
    'The image’s alt text. Empty by default, so screen readers skip the image; describe it only when it shows something the text doesn’t.',
  ],
  [
    'orientation',
    "'vertical' | 'horizontal'",
    "'vertical'",
    'vertical stacks the badge above the content; horizontal is full width, with the badge on the left. Horizontal cards can’t be centered or have an image.',
  ],
  ['centered', 'boolean', 'false', 'Centre-aligns everything in a vertical card.'],
  [
    'highlighted',
    'boolean',
    'false',
    'A short gold accent on the border: down the left edge of a vertical card, across the top of a horizontal one.',
  ],
  ['borderless', 'boolean', 'false', 'Hides the border. The card keeps its size, so it lines up with bordered cards.'],
  ['className', 'string', '—', 'Added to the root, after the card’s own classes.'],
  ['…props', 'HTMLAttributes<HTMLElement>', '—', 'Any other attributes (id, aria-*, data-*) go on the <article>.'],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  { id: 'badge', region: 'Badge', prop: <code>badge</code>, figma: 'Show leading media' },
  {
    id: 'title',
    region: 'Title',
    prop: (
      <>
        <code>title</code>, with <code>titleElement</code> and <code>titleSize</code>; <code>linkElement</code> makes it
        a link with a chevron
      </>
    ),
    figma: 'Title text',
  },
  {
    id: 'image',
    region: 'Image',
    prop: (
      <>
        <code>imageSrc</code>, with <code>imageAlt</code>
      </>
    ),
    figma: 'Show image, media-container',
  },
  {
    id: 'description',
    region: 'Description',
    prop: (
      <>
        <code>description</code>, with <code>clampDescription</code>
      </>
    ),
    figma: 'Show description',
  },
  { id: 'body', region: 'Body', prop: <code>children</code>, figma: 'Show entries, entries' },
  { id: 'buttons', region: 'Buttons', prop: <code>buttons</code>, figma: 'Show footer, Show primary actions' },
  { id: 'orientation', region: 'Orientation', prop: <code>orientation</code>, figma: 'card-vertical, card-horizontal' },
  { id: 'highlighted', region: 'Highlighted border', prop: <code>highlighted</code>, figma: 'Show highlighted border' },
];

const keyboardRows = [
  ['Tab', 'Moves to the next link or button in the card, in reading order. The card itself isn’t a tab stop.'],
  ['Shift+Tab', 'Moves back through the same links and buttons.'],
  ['Enter', 'Follows the focused link, the title or one in the body, or presses the focused button.'],
  ['Space', 'Presses the focused button. On a link, it scrolls the page, as anywhere else.'],
  ['Escape', 'Closes the full-description popover and returns focus to its info button.'],
] as const satisfies readonly KeyboardRow[];

// #region full-example
const permitBadge = <Badge icon={faFileLines} variant="lightBlue" />;
const permitLink = <Link to="/services" />;
const saveButton = (
  <Button variant="secondary" size="small">
    Save for later
  </Button>
);

function FullExample(): JSX.Element {
  return (
    <Card
      title="Apply for a permit"
      description="Start a new application or continue one you've saved."
      badge={permitBadge}
      linkElement={permitLink}
      buttons={saveButton}
    />
  );
}
// #endregion full-example

// #region content
const idBadge = <Badge icon={faIdCard} />;
const draftButtons = (
  <>
    <Button variant="primary" size="small">
      Continue
    </Button>
    <Button variant="tertiary" size="small">
      Delete
    </Button>
  </>
);

function ContentExamples(): JSX.Element {
  return (
    <>
      <Card title="Title only" />
      <Card title="With a description" description="A short summary of what this is." />
      <Card title="With a badge" description="The badge is decorative." badge={idBadge} />
      <Card title="With body content" description="Children render between the description and buttons.">
        <ul>
          <li>Submitted 12 November 2026</li>
          <li>Reference SDG-0042</li>
        </ul>
      </Card>
      <Card title="With buttons" description="Actions sit at the bottom." buttons={draftButtons} />
    </>
  );
}
// #endregion content

// #region buttons
const continueButton = (
  <Button variant="primary" size="small">
    Continue
  </Button>
);

function ButtonExamples(): JSX.Element {
  return (
    <>
      <Card title="Short" description="One line." buttons={continueButton} />
      <Card
        title="Longer"
        description="A longer description that wraps over several lines, so this card sets the height of the row."
        buttons={continueButton}
      />
      <Card title="Title only" buttons={continueButton} />
    </>
  );
}
// #endregion buttons

// #region orientation
const homeBadge = <Badge icon={faHouse} variant="link" />;
const actionButton = (
  <Button variant="secondary" size="small">
    Action
  </Button>
);

function OrientationExamples(): JSX.Element {
  return (
    <>
      <div className={styles['grid']}>
        <Card title="Vertical" description="The default orientation." badge={homeBadge} buttons={actionButton} />
        <Card
          centered
          title="Centered"
          description="Vertical, everything centre-aligned."
          badge={homeBadge}
          buttons={actionButton}
        />
      </div>
      <Card
        orientation="horizontal"
        title="Horizontal"
        description="Full width, with the badge on the left and the content stacked beside it."
        badge={homeBadge}
        buttons={actionButton}
      />
    </>
  );
}
// #endregion orientation

// #region highlighted
function HighlightedExamples(): JSX.Element {
  return (
    <>
      <div className={styles['grid']}>
        <Card highlighted title="Vertical" description="The accent runs down the left edge." badge={homeBadge} />
      </div>
      <Card
        highlighted
        orientation="horizontal"
        title="Horizontal"
        description="The accent runs across the top edge."
        badge={homeBadge}
      />
    </>
  );
}
// #endregion highlighted

// #region image
function ImageExamples(): JSX.Element {
  return (
    <>
      <Card
        title="Decorative image"
        description="The default: empty alt text, so screen readers skip the image."
        imageSrc={sampleImage}
        linkElement={permitLink}
      />
      <Card
        title="Meaningful image"
        description="imageAlt says what the image shows, for people who can't see it."
        imageSrc={sampleImage}
        imageAlt="Hills under a gold sun, the view from the permit site"
      />
    </>
  );
}
// #endregion image

// #region clamp
const longDescription =
  'Start a new application, continue one you saved earlier, or check on one you have already sent. You will need your BC Services Card and about 20 minutes. Some permits also ask for a site plan.';

function ClampExamples(): JSX.Element {
  return (
    <>
      <Card title="Not clamped" description={longDescription} />
      <Card title="Clamped" description={longDescription} clampDescription />
      <Card title="Clamped, but it fits" description="A short description." clampDescription />
    </>
  );
}
// #endregion clamp

// #region links
const servicesLink = <Link to="/services" />;
const servicesCardLink = (
  <DesignSystemLink href="https://www2.gov.bc.ca/gov/content/governments/government-id/bc-services-card" />
);
const contactLink = <Link to="/contact-us" />;
const servicesBadge = <Badge icon={faFileLines} variant="lightBlue" />;
const contactBadge = <Badge icon={faIdCard} variant="blue" />;
const linkButtons = (
  <>
    <Link to="/services" isButton buttonVariant="primary" size="small">
      Start an application
    </Link>
    <Button variant="tertiary" size="small">
      Save for later
    </Button>
  </>
);

function LinkExamples(): JSX.Element {
  return (
    <>
      <div className={styles['grid']}>
        <Card
          title="Services"
          description="An internal title link: the app's router Link."
          badge={servicesBadge}
          linkElement={servicesLink}
        />
        <Card
          title="BC Services Card"
          description="An external title link: the design-system Link with an href."
          linkElement={servicesCardLink}
        />
        <Card
          title="Apply for a permit"
          description="A link styled as a button, beside a button."
          buttons={linkButtons}
        />
        <Card title="Need help?">
          <p>
            Read the <Link to="/help">help pages</Link> or{' '}
            <DesignSystemLink href="https://www2.gov.bc.ca/">visit gov.bc.ca</DesignSystemLink>.
          </p>
        </Card>
      </div>
      <Card
        orientation="horizontal"
        title="Contact us"
        description="A title link on a horizontal card."
        badge={contactBadge}
        linkElement={contactLink}
      />
    </>
  );
}
// #endregion links

export function CardPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} figmaUrl={page.figmaUrl}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <div className={styles['grid']}>
            <FullExample />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <DoDont
          recommended={
            <>
              <li>Use cards for a group of comparable items: vertical cards in a grid, horizontal cards in a list.</li>
              <li>Give each card one clear destination, in its title link.</li>
              <li>Keep titles short and in sentence case, and descriptions to about 70 to 80 characters.</li>
              <li>Add only the buttons that item needs.</li>
            </>
          }
          avoid={
            <>
              <li>Wrapping the whole card in a link, especially around buttons.</li>
              <li>A button that goes to the same place as the title link.</li>
              <li>Icon-only buttons without an accessible name.</li>
              <li>Relying on colour alone, such as the badge&apos;s, to carry meaning.</li>
            </>
          }
        />
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <p>
          The card&apos;s regions, the prop that fills each one, and its name in the designers&apos; Figma component. A
          region shows only when its prop is given: there are no <code>show…</code> props.
        </p>
        <AnatomyTable component="Card" caption="Card regions" rows={anatomyRows} />
        <WorkInProgress description="In Figma but not in code yet: the info icon beside the title (Show title info), metadata beside the buttons (Show metadata) and secondary actions such as a bookmark (Show secondary actions). Figma's vertical card is also a fixed height with 4px gaps; this one fills its row and uses 8px and 16px gaps. These are questions for the designers." />
      </DevSection>

      <DevSection
        id="content"
        title="Content"
        description="Only the title is required. Each slot renders only when it's given."
      >
        <ExamplePreview label="Content" code={extractExample(source, 'content')}>
          <div className={styles['grid']}>
            <ContentExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="buttons"
        title="Buttons"
        description="Buttons always sit at the bottom of the card, so they line up across a grid row whatever the content above them."
      >
        <ExamplePreview label="Buttons" code={extractExample(source, 'buttons')}>
          <div className={styles['grid']}>
            <ButtonExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="orientation"
        title="Orientation"
        description="Vertical by default, and centered centre-aligns it. horizontal puts the badge on the left at full width."
      >
        <ExamplePreview label="Orientation" code={extractExample(source, 'orientation')}>
          <div className={styles['rows']}>
            <OrientationExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="highlighted"
        title="Highlighted border"
        description="highlighted adds a short gold accent to the border. It's decorative: it doesn't tell anyone anything."
      >
        <ExamplePreview label="Highlighted border" code={extractExample(source, 'highlighted')}>
          <div className={styles['rows']}>
            <HighlightedExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="image"
        title="Image"
        description="imageSrc puts an image between the title and the description, at the card's full width. Vertical cards only."
      >
        <ExamplePreview label="Image" code={extractExample(source, 'image')}>
          <div className={styles['grid']}>
            <ImageExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="clamp" title="Description clamp">
        <p>
          <code>clampDescription</code> cuts the description off after 3 lines, with an ellipsis. When the text is cut
          off, an info button appears after it and opens the full description in a popover; when the text fits, there is
          no button.
        </p>
        <WorkInProgress description="The popover is a proposal for the designers to review." />
        <ExamplePreview label="Description clamp" code={extractExample(source, 'clamp')}>
          <div className={styles['grid']}>
            <ClampExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="border"
        title="Border"
        description="Cards have a border by default. borderless hides it without changing the card's size."
      >
        <ExamplePreview label="Border" code={extractExample(source, 'border')}>
          <div className={styles['grid']}>
            {/* #region border */}
            <Card title="Bordered" description="The default." />
            <Card borderless title="Borderless" description="No border; same size." />
            {/* #endregion border */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="links" title="Links">
        <p>
          The title can be a link: pass a link with no children as <code>linkElement</code> and the card puts the title
          inside it. Use the app's router <code>Link</code> with <code>to</code> for internal links, and the
          design-system <code>Link</code> with an <code>href</code> for external ones. Buttons can be links styled as
          buttons (<code>isButton</code>), and the body can hold links of its own. Each link is separate; the card
          itself isn't clickable.
        </p>
        <ExamplePreview label="Links" code={extractExample(source, 'links')}>
          <div className={styles['rows']}>
            <LinkExamples />
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="title"
        title="Title element and size"
        description="titleElement sets what the title is, for the page outline; titleSize sets how big it looks. They're independent."
      >
        <ExamplePreview label="Title element and size" code={extractExample(source, 'title')}>
          <div className={styles['grid']}>
            {/* #region title */}
            <Card title="Paragraph, medium" description="The defaults: a p at 16px." />
            <Card titleSize="large" title="Paragraph, large" description="A p at 20px." />
            <Card titleElement="h3" title="Heading 3, medium" description="An h3 at 16px." />
            <Card titleElement="h2" titleSize="large" title="Heading 2, large" description="An h2 at 20px." />
            {/* #endregion title */}
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        keyboard={keyboardRows}
        done={
          <>
            <li>
              The card is an <code>&lt;article&gt;</code> named by its title, so screen readers say the title when
              someone moves into it.
            </li>
            <li>
              The badge is a <code>Badge</code>, which is hidden from screen readers unless it has a <code>title</code>.
            </li>
            <li>
              A title link&apos;s chevron is hidden from screen readers, so the link&apos;s name is just the title. The
              link is underlined, so it isn&apos;t marked by colour alone, and has a focus ring matching BCDS&apos;s.
            </li>
            <li>
              For people who ask for reduced motion, the chevron moves on hover without animating. (It still moves; only
              the slide is removed.)
            </li>
            <li>
              The card itself isn&apos;t clickable. Only the title link, buttons and links inside are, so nothing
              interactive is nested in another link or button.
            </li>
            <li>
              An image has empty alt text unless you give <code>imageAlt</code>, so screen readers skip it.
            </li>
            <li>
              The gold accent from <code>highlighted</code> is decorative, a CSS pseudo-element that screen readers
              don&apos;t see.
            </li>
            <li>
              A clamped description is cut off visually only: the whole text stays in the page for screen readers and
              copying. When it&apos;s cut off, an info button named &quot;Full description of&quot; the card&apos;s
              title opens the full text in a popover. The button opens with a click, a tap, Enter or Space, and the
              popover closes with Escape or a click outside, returning focus to the button.
            </li>
            <li>
              Colours come from BCDS tokens, which meet contrast requirements on the card&apos;s white background.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Set <code>titleElement</code> to fit the page outline: one level below the heading the cards sit under
              (usually <code>h3</code> under an <code>h2</code>), without skipping levels. Keep the default{' '}
              <code>p</code> only when the cards aren&apos;t sections someone would navigate to. Set the size separately
              with <code>titleSize</code>.
            </li>
            <li>
              Give each card a title that makes sense on its own and differs from the other cards&apos; titles. It names
              the card and any title link, so &quot;Learn more&quot; repeated across cards isn&apos;t enough.
            </li>
            <li>
              Make button and link text say what it does. If cards in a group share a label like &quot;Apply&quot;, give
              each an <code>aria-label</code> that includes the card&apos;s subject, such as &quot;Apply for a
              permit&quot;.
            </li>
            <li>
              Put a group of cards in a list (a <code>&lt;ul&gt;</code> with an <code>&lt;li&gt;</code> per card), so
              screen readers say how many there are. The card fills its list item&apos;s height.
            </li>
            <li>
              Don&apos;t wrap a card in a link or button to make all of it clickable. Use <code>linkElement</code> to
              link the title instead.
            </li>
            <li>
              Give the badge a <code>title</code> only when it carries meaning that the text beside it doesn&apos;t.
            </li>
            <li>
              If an external title link opens a new tab, say so in its accessible name, e.g.{' '}
              <code>ariaLabel=&quot;BC Services Card (opens in a new tab)&quot;</code> on the design-system{' '}
              <code>Link</code>.
            </li>
            <li>
              Leave <code>imageAlt</code> empty when the image is decorative, as most card images are. Set it only when
              the image shows something the card&apos;s text doesn&apos;t, and then say what it shows.
            </li>
            <li>
              Use <code>clampDescription</code> when a long description would make cards in a group uneven. The full
              text is still one press away, but it&apos;s easier to read when it isn&apos;t hidden, so keep descriptions
              short where you can.
            </li>
            <li>
              Don&apos;t rely on <code>highlighted</code> to mark a card as different or important: it&apos;s colour
              alone. Say it in the text too.
            </li>
            <li>
              Don&apos;t change the card&apos;s colours through <code>className</code>: it can break contrast.
            </li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="Card props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
