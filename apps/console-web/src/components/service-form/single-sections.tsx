import { Checkbox, CheckboxGroup } from '@repo/design-system/components/checkbox';
import { Select } from '@repo/design-system/components/select';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import { type CodeListName, listOptions } from '../../api/code-lists';
import { DURATION_UNITS } from '../services/labels';
import { useForm } from './form-context';
import { FORMAT_HINT } from './form-labels';
import { DESCRIPTION_MAX, NAME_MAX } from './form-limits';
import type { ChoiceSection } from './form-values';
import { headingId, Section } from './section';

import styles from './service-form.module.css';

export function NameSection() {
  const { values, errors, edits } = useForm();
  const change = useCallback((name: string) => edits.set('name', { name }), [edits]);
  return (
    <Section id="name" hasOwnError>
      <TextField
        size="small"
        aria-labelledby={headingId('name')}
        maxLength={NAME_MAX}
        value={values.name}
        onChange={change}
        isInvalid={errors['name'] !== undefined}
        errorMessage={errors['name']}
      />
    </Section>
  );
}

export function DescriptionSection() {
  const { values, errors, edits } = useForm();
  const change = useCallback((description: string) => edits.set('description', { description }), [edits]);
  return (
    <Section id="description" hint="What the service does and who would use it, in plain words." hasOwnError>
      <div className={styles.tall}>
        <TextArea
          aria-labelledby={headingId('description')}
          description={FORMAT_HINT}
          maxLength={DESCRIPTION_MAX}
          value={values.description}
          onChange={change}
          isInvalid={errors['description'] !== undefined}
          errorMessage={errors['description']}
        />
      </div>
    </Section>
  );
}

interface CheckboxSectionProps {
  id: Exclude<ChoiceSection, 'hasCompetentAuthority'>;
  list: CodeListName;
  hint: string;
}

/** A short B.C. list, every entry in view. What is chosen keeps the list's order. */
export function CheckboxSection({ id, list, hint }: Readonly<CheckboxSectionProps>) {
  const { values, choices, saved, edits } = useForm();
  const options = useMemo(
    () =>
      listOptions(
        choices.lists[list],
        saved[id].map((entry) => entry.id),
      ),
    [choices, id, list, saved],
  );
  const change = useCallback(
    (chosen: string[]) =>
      edits.set(id, { [id]: options.map((option) => option.id).filter((option) => chosen.includes(option)) }),
    [edits, id, options],
  );
  const current = values[id];
  const value = useMemo(() => [...current], [current]);
  return (
    <Section id={id} hint={hint}>
      <div className={styles.checkboxes}>
        <CheckboxGroup aria-labelledby={headingId(id)} value={value} onChange={change}>
          {options.map((option) => (
            <Checkbox key={option.id} value={option.id}>
              {option.label}
            </Checkbox>
          ))}
        </CheckboxGroup>
      </div>
    </Section>
  );
}

const UNIT_LABELS = { minute: 'Minutes', hour: 'Hours', day: 'Days', week: 'Weeks', month: 'Months', year: 'Years' };
const UNITS = DURATION_UNITS.map((unit) => ({ id: unit, label: UNIT_LABELS[unit] }));

/** One duration as a number and a unit. */
export function ProcessingTimeSection() {
  const { values, errors, edits } = useForm();
  const { processingCount, processingUnit } = values;
  const error = errors['processingTime'];
  const changeCount = useCallback((count: string) => edits.set('processingTime', { processingCount: count }), [edits]);
  const changeUnit = useCallback(
    (key: Key | null) => {
      const unit = DURATION_UNITS.find((known) => known === key);
      if (unit) edits.set('processingTime', { processingUnit: unit });
    },
    [edits],
  );
  return (
    <Section id="processingTime" hint="How long it usually takes from applying to an answer." hasOwnError>
      <div className={styles.fields}>
        <TextField
          size="small"
          label="Number"
          inputMode="numeric"
          value={processingCount}
          onChange={changeCount}
          isInvalid={error !== undefined}
          errorMessage={error}
        />
        <Select size="small" label="Unit" items={UNITS} value={processingUnit} onChange={changeUnit} />
      </div>
    </Section>
  );
}
