import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { type MouseEvent, type RefObject, useCallback } from 'react';

import { goToField, goToSection } from './focus';
import type { ListedError } from './form-errors';
import { FORM_SECTIONS, type FormSection, sectionLabel } from './form-labels';

import styles from './service-form.module.css';

/** A link inside the form. It moves there without changing the address, which would count as going somewhere. */
function FormLink({ id, onGo, children }: Readonly<{ id: string; onGo: (id: string) => void; children: string }>) {
  const go = useCallback(
    (event: MouseEvent) => {
      event.preventDefault();
      onGo(id);
    },
    [id, onGo],
  );
  return (
    <a href={`#${id}`} onClick={go} className={styles.formLink}>
      {children}
    </a>
  );
}

interface ErrorSummaryProps {
  errors: readonly ListedError[];
  summaryRef: RefObject<HTMLElement | null>;
}

/** What to correct before the draft can be saved, each a link to its field. */
export function ErrorSummary({ errors, summaryRef }: Readonly<ErrorSummaryProps>) {
  if (errors.length === 0) return null;
  return (
    <section ref={summaryRef} className={styles.summary} tabIndex={-1} aria-label="Problems to correct">
      <InlineAlert variant="danger">
        <div className={styles.alert}>
          <strong>Your changes were not saved</strong>
          <p>{errors.length === 1 ? 'Correct this, then save again:' : 'Correct these, then save again:'}</p>
          <ul>
            {errors.map(({ id, label, message }) => (
              <li key={id}>
                <FormLink id={id} onGo={goToField}>
                  {label}
                </FormLink>
                : {message}
              </li>
            ))}
          </ul>
        </div>
      </InlineAlert>
    </section>
  );
}

/** Every section, to jump to; hidden where there isn't room beside the form. */
export function SectionList() {
  return (
    <nav aria-label="Sections" className={styles.sectionList}>
      <ul>
        {FORM_SECTIONS.map(({ id }) => (
          <li key={id}>
            <FormLink id={id} onGo={goToSection}>
              {sectionLabel(id)}
            </FormLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** What the draft as last saved still needs before it can be published (R8), each a link to its section. */
export function StillNeeded({ missing }: Readonly<{ missing: readonly string[] }>) {
  const needed = FORM_SECTIONS.map(({ id }) => id).filter((id: FormSection) => missing.includes(id));
  if (needed.length === 0) return null;
  return (
    <div className={styles.needed}>
      <p id="still-needed">Still needed before this can be published:</p>
      <ul aria-labelledby="still-needed">
        {needed.map((id) => (
          <li key={id}>
            <FormLink id={id} onGo={goToSection}>
              {sectionLabel(id)}
            </FormLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
