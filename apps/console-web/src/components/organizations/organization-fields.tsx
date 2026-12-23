import { Select } from '@repo/design-system/components/select';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import { listOptions } from '../../api/code-lists';
import { textOf } from '../../api/localized';
import type { Organization } from '../../api/organizations';
import type { OrganizationErrors, OrganizationField, OrganizationValues } from './organization-values';
import type { OrganizationChoices } from './use-organizations';

const NAME_MAX = 150;
const TEXT_MAX = 500;
const DESCRIPTION_MAX = 5000;
/** react-aria has no empty choice, so "None" has an id of its own. */
const NONE = { id: 'none', label: 'None' };

interface FieldsProps {
  values: OrganizationValues;
  errors: OrganizationErrors;
  onChange: (field: OrganizationField, value: string) => void;
}

interface FieldProps extends FieldsProps {
  field: OrganizationField;
  label: string;
  description?: string;
}

/** What every field takes from the form: its value, its error and how it changes. */
function useField({ field, values, errors, onChange }: FieldProps) {
  const change = useCallback((value: string) => onChange(field, value), [field, onChange]);
  const errorMessage = errors[field];
  return { value: values[field], change, isInvalid: errorMessage !== undefined, errorMessage };
}

function LineField(props: Readonly<FieldProps & { maxLength?: number; type?: 'text' | 'tel' | 'url' }>) {
  const { value, change, isInvalid, errorMessage } = useField(props);
  return (
    <TextField
      label={props.label}
      description={props.description}
      name={props.field}
      type={props.type}
      maxLength={props.maxLength ?? TEXT_MAX}
      value={value}
      onChange={change}
      isInvalid={isInvalid}
      errorMessage={errorMessage}
    />
  );
}

function AreaField(props: Readonly<FieldProps & { maxLength?: number }>) {
  const { value, change, isInvalid, errorMessage } = useField(props);
  return (
    <TextArea
      label={props.label}
      description={props.description}
      name={props.field}
      maxLength={props.maxLength}
      value={value}
      onChange={change}
      isInvalid={isInvalid}
      errorMessage={errorMessage}
    />
  );
}

type Option = typeof NONE;

/** A choice from a list; an optional one starts with "None". */
function ChoiceField(props: Readonly<FieldProps & { options: readonly Option[]; isOptional?: boolean }>) {
  const { options, isOptional = false } = props;
  const { value, change, isInvalid, errorMessage } = useField(props);
  const items = useMemo(() => (isOptional ? [NONE, ...options] : [...options]), [isOptional, options]);
  const choose = useCallback((key: Key | null) => change(key === null || key === NONE.id ? '' : String(key)), [change]);
  return (
    <Select
      label={props.label}
      description={props.description}
      placeholder="Choose one"
      items={items}
      value={value || (isOptional ? NONE.id : null)}
      onChange={choose}
      isInvalid={isInvalid}
      errorMessage={errorMessage}
    />
  );
}

/** The organizations this one can be part of: every current one but itself, and the parent it has even if retired. */
function parentOptions(organizations: readonly Organization[], organization?: Organization): Option[] {
  const options = organizations
    .filter(({ id }) => id !== organization?.id)
    .map(({ id, prefLabel }) => ({ id, label: textOf(prefLabel) }));
  const parent = organization?.subOrganizationOf;
  if (!parent || options.some(({ id }) => id === parent.id)) return options;
  return [{ id: parent.id, label: `${textOf(parent.prefLabel)} (retired)` }, ...options];
}

interface OrganizationFieldsProps extends FieldsProps {
  choices: OrganizationChoices;
  /** The organization being edited; undefined for a new one. */
  organization?: Organization;
}

export function OrganizationFields({ choices, organization, ...form }: Readonly<OrganizationFieldsProps>) {
  const { lists, organizations } = choices;
  const types = useMemo(
    () => listOptions(lists.organizationTypes, organization?.classification ? [organization.classification.id] : []),
    [lists, organization],
  );
  const regions = useMemo(
    () => listOptions(lists.regions, organization ? [organization.spatial.id] : []),
    [lists, organization],
  );
  const parents = useMemo(() => parentOptions(organizations, organization), [organizations, organization]);
  return (
    <>
      <LineField {...form} field="prefLabel" label="Name" maxLength={NAME_MAX} />
      <AreaField {...form} field="altLabel" label="Other names (optional)" description="One per line, e.g. BCH" />
      <ChoiceField {...form} field="classification" label="Type (optional)" options={types} isOptional />
      <ChoiceField {...form} field="spatial" label="Region" description="The area it serves" options={regions} />
      <ChoiceField {...form} field="subOrganizationOf" label="Part of (optional)" options={parents} isOptional />
      <AreaField {...form} field="description" label="Description (optional)" maxLength={DESCRIPTION_MAX} />
      <LineField
        {...form}
        field="homepage"
        label="Home page (optional)"
        description="Starts with https://"
        type="url"
      />
      <LineField {...form} field="telephone" label="Phone (optional)" type="tel" />
      <LineField {...form} field="email" label="Email (optional)" />
      <LineField
        {...form}
        field="contactPage"
        label="Contact page (optional)"
        description="Starts with https://"
        type="url"
      />
    </>
  );
}
