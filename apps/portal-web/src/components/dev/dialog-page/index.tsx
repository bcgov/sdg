import { Button } from '@repo/design-system/components/button';
import { ButtonGroup } from '@repo/design-system/components/button-group';
import { Dialog, DialogTrigger } from '@repo/design-system/components/dialog';
import { Heading } from '@repo/design-system/components/heading';
import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { Modal } from '@repo/design-system/components/modal';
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

import styles from './dialog-page.module.css';

const page = devPage('/dev/dialog');

const BCDS_DOCS = 'https://designsystem.gov.bc.ca/react-components/';

const KEYBOARD = [
  ['Enter', 'On the trigger button: opens the dialog, with focus inside it.'],
  ['Tab', 'Moves between the controls in the dialog. Focus stays in the dialog while it’s open.'],
  ['Escape', 'Closes the dialog and returns focus to the button that opened it.'],
] as const;

const usageCode = `${importCode(page)}
import { Modal } from '@repo/design-system/components/modal';`;

// #region full-example
function WithdrawDialog(): JSX.Element {
  return (
    <DialogTrigger>
      <Button variant="secondary" danger>
        Withdraw application
      </Button>
      <Modal isDismissable>
        <Dialog isCloseable aria-labelledby="withdraw-heading">
          {({ close }) => (
            <div className={styles['body']}>
              <Heading level={2} id="withdraw-heading">
                Withdraw your application?
              </Heading>
              <p>You can apply again later, but you&apos;ll need to start a new application.</p>
              <ButtonGroup ariaLabel="Withdraw application">
                <Button variant="primary" danger onPress={close}>
                  Withdraw application
                </Button>
                <Button variant="secondary" onPress={close}>
                  Keep application
                </Button>
              </ButtonGroup>
            </div>
          )}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}
// #endregion full-example

export function DialogPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} status={page.status}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <WithdrawDialog />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          A dialog is three parts: a <code>DialogTrigger</code> around the button that opens it, a <code>Modal</code>{' '}
          that dims the page behind it, and the <code>Dialog</code> itself, named by its heading.
        </p>
        <CodeBlock label="Usage" code={usageCode} />
      </DevSection>

      <DevSection id="when" title="When to use it">
        <ul>
          <li>To confirm something that can&apos;t be undone, such as withdrawing or deleting.</li>
          <li>For a short, focused task that doesn&apos;t need its own page.</li>
          <li>
            Not for long forms or anything people may want to come back to: give those a page. On the Services page,
            search tools open in a sheet built from <code>Modal</code> and <code>Dialog</code>.
          </li>
        </ul>
      </DevSection>

      <AccessibilityNotes
        keyboard={KEYBOARD}
        done={
          <>
            <li>Focus moves into the dialog when it opens, stays there, and returns to the trigger when it closes.</li>
            <li>The page behind it is hidden from screen readers while it&apos;s open.</li>
            <li>
              Escape closes it. With <code>isDismissable</code>, so does a click outside it.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Give it a heading and point <code>aria-labelledby</code> at it, so the dialog is announced by name.
            </li>
            <li>
              Label the buttons with what they do (&quot;Withdraw application&quot;, &quot;Keep application&quot;), not
              &quot;Yes&quot; and &quot;No&quot;.
            </li>
          </>
        }
      />

      <DevSection id="bcds-docs" title="BCDS docs">
        <p>
          This project uses Dialog and Modal as BCDS ships them. For their full API, see the{' '}
          <DesignSystemLink href={BCDS_DOCS}>BCDS React components</DesignSystemLink>.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
