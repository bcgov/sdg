import { Heading } from '@repo/design-system/components/heading';
import type { ReactNode } from 'react';

import { useForm } from './form-context';
import { FORM_SECTIONS, type FormSection, sectionLabel } from './form-labels';

import styles from './service-form.module.css';

export const headingId = (id: FormSection) => `${id}-heading`;

interface SectionProps {
  id: FormSection;
  hint?: string;
  /** Its error shows by a field of its own; otherwise the section shows it. */
  hasOwnError?: boolean;
  children: ReactNode;
}

/** One section of the form. Its id is the property's name, which other pages link to; focus can move to it. */
export function Section({ id, hint, hasOwnError = false, children }: Readonly<SectionProps>) {
  const { errors } = useForm();
  const isRequired = FORM_SECTIONS.some((section) => section.id === id && section.isRequired);
  const error = hasOwnError ? undefined : errors[id];
  return (
    <section id={id} className={styles.section} tabIndex={-1} aria-labelledby={headingId(id)}>
      <div className={styles.sectionHeader}>
        <Heading level={2} id={headingId(id)}>
          {sectionLabel(id)}
        </Heading>
        {isRequired && <span className={styles.required}>Needed to publish</span>}
      </div>
      {hint && <p className={styles.hint}>{hint}</p>}
      {error && <p className={styles.error}>{error}</p>}
      {children}
    </section>
  );
}
