import { Select } from '@repo/design-system/components/select';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import { type CodeListName, listOptions } from '../../api/code-lists';
import { useForm, useRow } from './form-context';
import { fieldId } from './form-errors';
import { fieldLabel, FORMAT_HINT } from './form-labels';
import { fieldMax } from './form-limits';
import type { RowField } from './form-values';

import styles from './service-form.module.css';

/** A limit shows once the text comes near it, not on every field. */
const isNear = (value: string, max: number) => value.length > max * 0.8;

interface RowFieldProps {
  field: RowField;
  isOptional?: boolean;
  description?: string;
}

/** What each of a row's fields takes from the form: its label, value and error, and how it changes. */
function useRowField({ field, isOptional = false }: RowFieldProps) {
  const { errors, edits } = useForm();
  const { section, row } = useRow();
  const { setRow } = edits;
  const { key } = row;
  const id = fieldId(section, key, field);
  const change = useCallback((value: string) => setRow(section, key, field, value), [setRow, section, key, field]);
  const label = fieldLabel(section, field);
  return {
    id,
    label: isOptional ? `${label} (optional)` : label,
    value: row[field] ?? '',
    change,
    errorMessage: errors[id],
    isInvalid: errors[id] !== undefined,
  };
}

export function LineField(props: Readonly<RowFieldProps & { type?: 'text' | 'tel' | 'url'; inputMode?: 'decimal' }>) {
  const { id, label, value, change, isInvalid, errorMessage } = useRowField(props);
  const max = fieldMax(props.field);
  return (
    <div id={id} className={styles.field}>
      <TextField
        size="small"
        label={label}
        description={isNear(value, max) ? `At most ${max} characters` : props.description}
        type={props.type}
        inputMode={props.inputMode}
        value={value}
        onChange={change}
        isInvalid={isInvalid}
        errorMessage={errorMessage}
      />
    </div>
  );
}

/** Longer text, which residents see as paragraphs and lists. */
export function AreaField(props: Readonly<RowFieldProps>) {
  const { id, label, value, change, isInvalid, errorMessage } = useRowField(props);
  const max = fieldMax(props.field);
  return (
    <div id={id} className={`${styles.field} ${styles.wide}`}>
      <TextArea
        label={label}
        description={props.description ?? FORMAT_HINT}
        maxLength={isNear(value, max) ? max : undefined}
        value={value}
        onChange={change}
        isInvalid={isInvalid}
        errorMessage={errorMessage}
      />
    </div>
  );
}

interface ChoiceFieldProps extends RowFieldProps {
  list: CodeListName;
  /** A choice after the list's own. */
  other?: { readonly id: string; readonly label: string };
}

const isString = (value: string | undefined): value is string => value !== undefined;

/** A choice from a B.C. list. A retired entry is offered only while the saved section has it. */
export function ChoiceField(props: Readonly<ChoiceFieldProps>) {
  const { list, other } = props;
  const { id, label, value, change, isInvalid, errorMessage } = useRowField(props);
  const { choices, saved } = useForm();
  const { section } = useRow();
  const items = useMemo(() => {
    const codes = saved[section].map((row) => ('type' in row ? row.type?.id : undefined)).filter(isString);
    return [...listOptions(choices.lists[list], codes), ...(other ? [other] : [])];
  }, [choices, list, other, saved, section]);
  const choose = useCallback((key: Key | null) => change(key === null ? '' : String(key)), [change]);
  return (
    <div id={id} className={styles.field}>
      <Select
        size="small"
        label={label}
        placeholder="Choose one"
        items={items}
        value={value || null}
        onChange={choose}
        isInvalid={isInvalid}
        errorMessage={errorMessage}
      />
    </div>
  );
}
