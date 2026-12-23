import { Button } from '@repo/design-system/components/button';
import { TextField, type TextFieldProps } from '@repo/design-system/components/text-field';
import { faMagnifyingGlass, faXmark, FontAwesomeIcon } from '@repo/design-system/icons';
import { useCallback, useMemo, useState, type JSX } from 'react';

import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './text-field-page.module.css';

const page = devPage('/dev/text-field');

const apiRows = [
  [
    'size',
    "'xsmall' | 'small' | 'medium' | 'large'",
    "'medium'",
    'Adds xsmall (24px, label text) and large (48px) to the upstream sizes.',
  ],
] as const satisfies readonly PropRow[];

const label = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// #region sizes
const sizes: NonNullable<TextFieldProps['size']>[] = ['xsmall', 'small', 'medium', 'large'];
// #endregion sizes

// #region icons
const SEARCH_ICON = <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden="true" />;
const CLEAR_ICON = <FontAwesomeIcon icon={faXmark} aria-hidden="true" />;

/** A search field with an icon on the left and, once it has text, a clear button on the right. */
function SearchField({ size }: Readonly<{ size: NonNullable<TextFieldProps['size']> }>): JSX.Element {
  const [value, setValue] = useState('Fishing licence');
  const clear = useCallback(() => setValue(''), []);
  const hasValue = value !== '';
  const clearButton = useMemo(
    () =>
      hasValue ? (
        <Button variant="tertiary" size="xsmall" isIconButton aria-label="Clear search" onPress={clear}>
          {CLEAR_ICON}
        </Button>
      ) : undefined,
    [hasValue, clear],
  );
  return (
    <TextField
      size={size}
      label={label(size)}
      iconLeft={SEARCH_ICON}
      iconRight={clearButton}
      value={value}
      onChange={setValue}
    />
  );
}
// #endregion icons

// #region states
function StateExamples({ size }: Readonly<{ size: NonNullable<TextFieldProps['size']> }>): JSX.Element {
  return (
    <div className={styles['rows']}>
      <TextField label={`${label(size)} required`} size={size} isRequired />
      <TextField label={`${label(size)} invalid`} size={size} isInvalid errorMessage="Enter a valid value." />
      <TextField label={`${label(size)} disabled`} size={size} isDisabled defaultValue="Can't change this" />
      <TextField label={`${label(size)} read only`} size={size} isReadOnly defaultValue="Read only" />
    </div>
  );
}
// #endregion states

export function TextFieldPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description} figmaUrl={page.figmaUrl}>
      <DevSection id="full-example" title="Full example">
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <div className={styles['fields']}>
            {/* #region full-example */}
            <TextField
              label="Email address"
              description="We'll send your confirmation here."
              type="email"
              size="large"
              isRequired
            />
            {/* #endregion full-example */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="sizes"
        title="Sizes"
        description="xsmall and large are this repo's additions; small and medium are the upstream field, untouched."
      >
        <ExamplePreview label="Sizes" code={extractExample(source, 'sizes')}>
          <div className={`${styles['rows']} ${styles['fields']}`}>
            {/* #region sizes */}
            {sizes.map((size) => (
              <TextField key={size} label={label(size)} size={size} defaultValue="Example text" />
            ))}
            {/* #endregion sizes */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection
        id="icons"
        title="Icons"
        description="iconLeft and iconRight at each size. In an xsmall field, icons drop to 14px and icon buttons to 16px so they stay inside the border."
      >
        <ExamplePreview label="Icons" code={extractExample(source, 'icons')}>
          <div className={`${styles['rows']} ${styles['fields']}`}>
            {sizes.map((size) => (
              <SearchField key={size} size={size} />
            ))}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="states" title="States" description="Required, invalid, disabled and read-only at each size.">
        <ExamplePreview label="States" code={extractExample(source, 'states')}>
          <div className={`${styles['groups']} ${styles['fields']}`}>
            {sizes.map((size) => (
              <section key={size} className={styles['example']} aria-labelledby={`text-field-${size}-states-heading`}>
                <p id={`text-field-${size}-states-heading`} className={styles['groupLabel']}>
                  {label(size)}
                </p>
                <StateExamples size={size} />
              </section>
            ))}
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              The label, description and error message are linked to the input, so screen readers read them all when the
              field is focused.
            </li>
            <li>
              <code>isRequired</code> adds &quot;(required)&quot; to the label in words, so it&apos;s part of the
              field&apos;s name. <code>isInvalid</code> adds an error icon and shows <code>errorMessage</code> as text,
              so neither relies on colour alone. Both are exposed to screen readers.
            </li>
            <li>
              The field gets the BCDS focus ring, and colours come from BCDS tokens that meet contrast requirements.
            </li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Give every field a visible <code>label</code>. Use <code>aria-label</code> instead only when something
              visible next to the field already labels it, as with a search box beside its button. Without a visible
              label, a required field shows no &quot;(required)&quot;.
            </li>
            <li>
              Don&apos;t use the placeholder as a label or for instructions: it disappears when someone types. Put hints
              in <code>description</code>.
            </li>
            <li>
              Write error messages that say how to fix the problem (&quot;Enter an email address like
              name@example.com&quot;), not just &quot;Invalid&quot;.
            </li>
            <li>
              Set <code>type</code> and <code>autoComplete</code> where they apply (<code>email</code>, <code>tel</code>
              , <code>name</code>), so browsers and assistive tools can fill them in.
            </li>
            <li>
              Hide icons (<code>aria-hidden=&quot;true&quot;</code>). An icon button inside the field, such as clear,
              needs an <code>aria-label</code>.
            </li>
            <li>
              <strong>Known limitation:</strong> in an xsmall field, an icon button shrinks to 16px, below the 24px WCAG
              minimum target size. Avoid icon buttons in xsmall fields, or use small or larger.
            </li>
            <li>
              Prefer <code>isReadOnly</code> to <code>isDisabled</code> for a value people need to read or copy: a
              disabled field can&apos;t be focused, and its text has lower contrast.
            </li>
          </>
        }
      />

      <DevSection
        id="api"
        title="API"
        description="Every other prop is the upstream BCDS text field's, passed straight through."
      >
        <PropTable caption="Props this repo changes" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
