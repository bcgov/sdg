import { createContext, useContext, useMemo } from 'react';

import type { ServiceContent } from '../../api/service-content';
import type { OrganizationChoices } from '../organizations/use-organizations';
import { type FormErrors, fieldId } from './form-errors';
import type { FormSection } from './form-labels';
import { blankRow, type FormRow, type FormValues, type RowField, type RowSection } from './form-values';

type Change = (update: (current: FormValues) => FormValues, isCorrected: (errorId: string) => boolean) => void;

const withRows = (
  values: FormValues,
  section: RowSection,
  update: (rows: readonly FormRow[]) => readonly FormRow[],
): FormValues => ({ ...values, [section]: update(values[section]) });

const withField = (rows: readonly FormRow[], key: string, patch: Partial<FormRow>) =>
  rows.map((row) => (row.key === key ? { ...row, ...patch } : row));
const withoutRow = (rows: readonly FormRow[], key: string) => rows.filter((row) => row.key !== key);

/** The ways a form changes. Each clears the errors it may have corrected. */
export function useFormEdits(change: Change) {
  return useMemo(
    () => ({
      set: (section: FormSection, patch: Partial<FormValues>) =>
        change(
          (values) => ({ ...values, ...patch }),
          // Its rows' errors too: another answer can take the rows away.
          (id) => id === section || id.startsWith(`${section}.`),
        ),
      setRow: (section: RowSection, key: string, field: RowField, value: string) =>
        change(
          (values) => withRows(values, section, (rows) => withField(rows, key, { [field]: value })),
          (id) => id === section || id === fieldId(section, key, field),
        ),
      addRow: (section: RowSection) =>
        change(
          (values) => withRows(values, section, (rows) => [...rows, blankRow(section)]),
          () => false,
        ),
      removeRow: (section: RowSection, key: string) =>
        change(
          (values) => withRows(values, section, (rows) => withoutRow(rows, key)),
          (id) => id === section || id.startsWith(`${section}.${key}.`),
        ),
    }),
    [change],
  );
}
type FormEdits = ReturnType<typeof useFormEdits>;

export interface FormState {
  readonly serviceId: string;
  readonly values: FormValues;
  readonly errors: FormErrors;
  /** The B.C. lists and organizations as they were when the form opened. */
  readonly choices: OrganizationChoices;
  /** What the draft holds as saved: a retired choice it has can stay. */
  readonly saved: ServiceContent;
  readonly edits: FormEdits;
  /** Says what changed to someone who can't see it, e.g. a row removed. */
  readonly announce: (text: string) => void;
}

const FormContext = createContext<FormState | null>(null);
export const FormProvider = FormContext;

export function useForm(): FormState {
  const form = useContext(FormContext);
  if (!form) throw new Error('the service form’s parts must be used inside FormProvider');
  return form;
}

interface RowState {
  readonly section: RowSection;
  readonly row: FormRow;
}
const RowContext = createContext<RowState | null>(null);
export const RowProvider = RowContext;

export function useRow(): RowState {
  const row = useContext(RowContext);
  if (!row) throw new Error('a row’s fields must be used inside RowProvider');
  return row;
}
