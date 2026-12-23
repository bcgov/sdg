import { Radio, RadioGroup } from '@repo/design-system/components/radio';
import { type ReactNode, useCallback } from 'react';

import type { AnsweredSection as AnsweredSectionId } from '../../api/service-content';
import { AreaField, ChoiceField, LineField } from './fields';
import { useForm, useRow } from './form-context';
import { ANSWERS, HTTPS_HINT } from './form-labels';
import { CUSTOM_DOCUMENT } from './form-values';
import { RepeatableRows } from './repeatable-rows';
import { headingId, Section } from './section';

export function ChannelsSection() {
  return (
    <Section id="hasChannel" hint="Every way someone can use or apply for the service.">
      <RepeatableRows section="hasChannel" addLabel="Add a way to access it">
        <ChoiceField field="type" list="accessTypes" />
        <LineField field="accessURL" type="url" description={HTTPS_HINT} isOptional />
        <AreaField field="description" isOptional />
        <AreaField field="openingHours" description="For example, Monday to Friday, 8:30 am to 4:30 pm" isOptional />
      </RepeatableRows>
    </Section>
  );
}

interface AnsweredSectionProps {
  id: AnsweredSectionId;
  hint: string;
  addLabel: string;
  children: ReactNode;
}

/** A section that opens with its answer, so that leaving it empty never reads as "none" (R9). */
function AnsweredSection({ id, hint, addLabel, children }: Readonly<AnsweredSectionProps>) {
  const { values, edits } = useForm();
  const { answers } = values;
  const answer = useCallback(
    (value: string) => {
      const chosen = ANSWERS[id].find(([known]) => known === value)?.[0];
      if (chosen) edits.set(id, { answers: { ...answers, [id]: chosen } });
    },
    [answers, edits, id],
  );
  return (
    <Section id={id} hint={hint}>
      <RadioGroup aria-labelledby={headingId(id)} value={answers[id]} onChange={answer}>
        {ANSWERS[id].map(([value, label]) => (
          <Radio key={value} value={value}>
            {label}
          </Radio>
        ))}
      </RadioGroup>
      {answers[id] === 'listed' && (
        <RepeatableRows section={id} addLabel={addLabel}>
          {children}
        </RepeatableRows>
      )}
    </Section>
  );
}

export function EligibilitySection() {
  return (
    <AnsweredSection id="holdsRequirement" hint="What someone must meet to use it." addLabel="Add a requirement">
      <ChoiceField field="type" list="eligibilityTypes" />
      <AreaField field="description" isOptional />
    </AnsweredSection>
  );
}

const ANOTHER_DOCUMENT = { id: CUSTOM_DOCUMENT, label: 'Another document (enter its name)' };

/** The name of a document the list doesn't have. It belongs to this service only (R11). */
function CustomDocumentName() {
  const { row } = useRow();
  return row.type === CUSTOM_DOCUMENT ? <LineField field="customName" /> : null;
}

export function DocumentsSection() {
  return (
    <AnsweredSection id="hasInputType" hint="What someone must have ready." addLabel="Add a document">
      <ChoiceField field="type" list="documentTypes" other={ANOTHER_DOCUMENT} />
      <CustomDocumentName />
      <AreaField field="description" isOptional />
    </AnsweredSection>
  );
}

export function CostsSection() {
  return (
    <AnsweredSection id="hasCost" hint="What someone pays. Give an amount, details or both." addLabel="Add a cost">
      <LineField field="amount" inputMode="decimal" description="For example, 30 or 12.50" />
      <AreaField field="description" />
    </AnsweredSection>
  );
}

export function OutputsSection() {
  return (
    <Section id="produces" hint="What someone has at the end, such as a licence or a payment.">
      <RepeatableRows section="produces" addLabel="Add a result">
        <ChoiceField field="type" list="resultTypes" />
        <LineField field="name" />
        <AreaField field="description" isOptional />
      </RepeatableRows>
    </Section>
  );
}

/** Optional while there is one contact; several each need it, to tell them apart. */
function ContactPurpose() {
  const { values } = useForm();
  return (
    <LineField
      field="purpose"
      description="For example, Billing questions"
      isOptional={values.contactPoint.length < 2}
    />
  );
}

export function ContactsSection() {
  return (
    <Section id="contactPoint" hint="Who can help. Give a phone number, an email address or a contact page.">
      <RepeatableRows section="contactPoint" addLabel="Add a contact">
        <ContactPurpose />
        <LineField field="hasTelephone" type="tel" />
        <LineField field="hasEmail" />
        <LineField field="contactPage" type="url" description={HTTPS_HINT} />
        <AreaField field="openingHours" description="For example, Monday to Friday, 8:30 am to 4:30 pm" isOptional />
      </RepeatableRows>
    </Section>
  );
}

export function LegislationSection() {
  return (
    <Section id="hasLegalResource" hint="Laws and regulations the service is based on.">
      <RepeatableRows section="hasLegalResource" addLabel="Add a law">
        <LineField field="name" />
        <LineField field="url" type="url" description={HTTPS_HINT} isOptional />
      </RepeatableRows>
    </Section>
  );
}
