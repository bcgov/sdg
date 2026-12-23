import { Heading } from '@repo/design-system/components/heading';
import type { JSX, ReactNode } from 'react';

import { DevSection } from '../dev-section';

import styles from './accessibility-notes.module.css';

/** A key or chord, with `+` between keys ("Shift+Tab"), and what it does. */
export type KeyboardRow = readonly [keys: string, action: ReactNode];

export interface AccessibilityNotesProps {
  /** What the component handles itself, as `<li>` elements. */
  done: ReactNode;
  /** What the person using it has to do, as `<li>` elements. Leave it out when there's nothing. */
  whenYouUse?: ReactNode;
  /** The second list's heading. Defaults to "When you use it". */
  whenYouUseTitle?: string;
  /** Shown before the lists, such as an example. */
  children?: ReactNode;
  /** The keys that work in the component, as a "Keyboard" table before the lists. */
  keyboard?: readonly KeyboardRow[];
}

function Keys({ keys }: Readonly<{ keys: string }>): JSX.Element {
  const parts = keys.split('+');
  return (
    <>
      {parts.map((key, index) => (
        <span key={key}>
          {index > 0 && ' + '}
          <kbd className={styles['key']}>{key}</kbd>
        </span>
      ))}
    </>
  );
}

/**
 * A dev page's "Accessibility notes" section: what the component does for you, then what's left to whoever uses it.
 * Its id is `accessibility`.
 */
export function AccessibilityNotes({
  done,
  whenYouUse,
  whenYouUseTitle = 'When you use it',
  children,
  keyboard,
}: Readonly<AccessibilityNotesProps>): JSX.Element {
  return (
    <DevSection id="accessibility" title="Accessibility notes">
      {children}
      {keyboard ? (
        <>
          <Heading level={3} id="accessibility-keyboard">
            Keyboard
          </Heading>
          <table className={styles['keyboard']} aria-labelledby="accessibility-keyboard">
            <thead>
              <tr>
                <th scope="col">Key</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {keyboard.map(([keys, action]) => (
                <tr key={keys}>
                  <th scope="row">
                    <Keys keys={keys} />
                  </th>
                  <td>{action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      <Heading level={3}>Done for you</Heading>
      <ul>{done}</ul>
      {whenYouUse ? (
        <>
          <Heading level={3}>{whenYouUseTitle}</Heading>
          <ul>{whenYouUse}</ul>
        </>
      ) : null}
    </DevSection>
  );
}
