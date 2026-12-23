import { FORM_SECTIONS, type FormSection, ROW_FIELDS, ROW_NAMES, sectionLabel } from './form-labels';
import { DESCRIPTION_MAX, fieldMax, NAME_MAX, ROWS_MAX } from './form-limits';
import {
  amountOf,
  type ChoiceSection,
  CUSTOM_DOCUMENT,
  type FormRow,
  type FormValues,
  processingTimeOf,
  type RowField,
  type RowSection,
  sentRows,
} from './form-values';

/** Messages by the id of the field each is about: a section's name, or `section.rowKey.field`. */
export type FormErrors = Readonly<Record<string, string>>;

export const fieldId = (section: RowSection, key: string, field: RowField) => `${section}.${key}.${field}`;

const isRowSection = (id: string): id is RowSection => id in ROW_NAMES;
const isSection = (id: string): id is FormSection => FORM_SECTIONS.some((section) => section.id === id);

const isChoice = (id: string): id is ChoiceSection =>
  id === 'hasCompetentAuthority' || id === 'addressee' || id === 'spatial' || id === 'isGroupedBy';

const isBlank = (value = '') => value.trim() === '';
const tooLong = (value: string, max: number) =>
  value.trim().length > max ? `Use at most ${max.toLocaleString('en-CA')} characters.` : undefined;

type Problem = readonly [RowField, string | undefined];

const noType = (row: FormRow, message = 'Choose a type.'): Problem => ['type', isBlank(row.type) ? message : undefined];
const noName = (row: FormRow): Problem => ['name', isBlank(row.name) ? 'Enter a name.' : undefined];

function costProblem({ amount = '', description }: FormRow): Problem {
  if (Number.isNaN(amountOf(amount))) return ['amount', 'Enter an amount such as 30 or 12.50.'];
  return ['amount', isBlank(amount) && isBlank(description) ? 'Enter an amount or details.' : undefined];
}

/** What each section's rows can't do without, by the field to correct. */
const ROW_CHECKS: Readonly<Record<RowSection, (row: FormRow) => readonly Problem[]>> = {
  hasChannel: (row) => [noType(row)],
  holdsRequirement: (row) => [noType(row)],
  hasInputType: (row) => [
    noType(row, 'Choose a document, or add one that isn’t in the list.'),
    ['customName', row.type === CUSTOM_DOCUMENT && isBlank(row.customName) ? 'Enter the document’s name.' : undefined],
  ],
  hasCost: (row) => [costProblem(row)],
  produces: (row) => [noType(row), noName(row)],
  contactPoint: ({ hasTelephone, hasEmail, contactPage }) => [
    [
      'hasTelephone',
      isBlank(hasTelephone) && isBlank(hasEmail) && isBlank(contactPage)
        ? 'Enter a phone number, an email address or a contact page.'
        : undefined,
    ],
  ],
  hasLegalResource: (row) => [noName(row)],
};

function rowErrors(section: RowSection, row: FormRow): [string, string | undefined][] {
  const lengths = ROW_FIELDS[section].map(([field]): Problem => [field, tooLong(row[field] ?? '', fieldMax(field))]);
  const problems = [...lengths, ...ROW_CHECKS[section](row)];
  return problems.map(([field, message]) => [fieldId(section, row.key, field), message]);
}

/** Several contacts each say what they are for, so that residents can tell them apart. */
const purposeErrors = (contacts: FormValues['contactPoint']): [string, string][] =>
  contacts.length < 2
    ? []
    : contacts
        .filter(({ purpose }) => isBlank(purpose))
        .map(({ key }) => [fieldId('contactPoint', key, 'purpose'), 'Enter what this contact is for.']);

/** What a save would be refused for, found without asking core-api. It checks web and email addresses itself. */
export function checkValues(values: FormValues): FormErrors {
  const time = processingTimeOf(values);
  const rows = sentRows(values);
  const found: [string, string | undefined][] = [
    ['name', isBlank(values.name) ? 'Enter a name.' : tooLong(values.name, NAME_MAX)],
    ['description', tooLong(values.description, DESCRIPTION_MAX)],
    [
      'hasCompetentAuthority',
      values.hasCompetentAuthority.length > ROWS_MAX ? `Choose at most ${ROWS_MAX} organizations.` : undefined,
    ],
    [
      'processingTime',
      time !== null && !/^PT?[1-9]\d{0,3}[DMYH]$/.test(time)
        ? 'Enter a whole number from 1 to 9,999, or leave it blank.'
        : undefined,
    ],
    ...FORM_SECTIONS.flatMap(({ id }) => (isRowSection(id) ? rows[id].flatMap((row) => rowErrors(id, row)) : [])),
    ...purposeErrors(rows.contactPoint),
  ];
  return Object.fromEntries(found.filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** The field in the form for what a request calls the rest of a row's path, e.g. `sdg.accessURL` or `description.en`. */
function fieldOf(section: RowSection, rest: string): RowField {
  const property = rest.replace(/^sdg\./, '').replace(/\.en$/, '');
  if (property === 'hasValue') return 'amount';
  const fields = ROW_FIELDS[section].map(([field]) => field);
  // A message about the row as a whole goes to its first field.
  return fields.find((field) => field === property) ?? fields[0] ?? 'type';
}

/** What core-api's messages are about: the values as they were sent, and what the form calls each choice. */
interface SentContent {
  readonly values: FormValues;
  readonly nameOf: (id: string) => string | undefined;
}

/** The field a refused path is, and the message with the name of the choice it is about, if it is one of several. */
function placeError(path: string, message: string, { values, nameOf }: SentContent): [string, string] | null {
  const [section = '', index, ...rest] = path.replace(/^sdg\.answers\./, '').split('.');
  if (!isSection(section)) return null;
  if (index === undefined || !/^\d+$/.test(index)) return [section, message];
  if (isRowSection(section)) {
    const row = sentRows(values)[section][Number(index)];
    return [row ? fieldId(section, row.key, fieldOf(section, rest.join('.'))) : section, message];
  }
  const name = isChoice(section)
    ? nameOf(values[section][Number(index)] ?? '')
    : section === 'relatedService' && values.relatedService[Number(index)]?.name;
  return [section, name ? `${name}: ${message}` : message];
}

/** A 400's `path: message` list by field, and what is about none of them. */
export function refusedFields(reasons: readonly string[], sent: SentContent) {
  const errors: Record<string, string> = {};
  const rest: string[] = [];
  for (const reason of reasons) {
    const [, path = '', message = ''] = /^([\w.]+): (.+)$/s.exec(reason) ?? [];
    const placed = placeError(path, message, sent);
    if (!placed) rest.push(reason);
    else errors[placed[0]] = [errors[placed[0]], placed[1]].filter(Boolean).join(' ');
  }
  return { errors: errors as FormErrors, rest };
}

export interface ListedError {
  readonly id: string;
  /** The field, as someone would look for it: "Way to access it 2, Web address". */
  readonly label: string;
  readonly message: string;
}

/** The errors in the page's order, each named by the section, row and field to look for. */
export function listErrors(errors: FormErrors, values: FormValues): ListedError[] {
  return FORM_SECTIONS.flatMap(({ id: section }) => {
    const own = errors[section];
    const listed: ListedError[] = own ? [{ id: section, label: sectionLabel(section), message: own }] : [];
    if (!isRowSection(section)) return listed;
    const inRows = values[section].flatMap(({ key }, index) =>
      ROW_FIELDS[section].flatMap(([field, label]) => {
        const id = fieldId(section, key, field);
        const message = errors[id];
        return message ? [{ id, label: `${ROW_NAMES[section]} ${index + 1}, ${label}`, message }] : [];
      }),
    );
    return listed.concat(inRows);
  });
}
