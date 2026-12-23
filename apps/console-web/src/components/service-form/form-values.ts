import { type LocalizedText, textOf, toLocalized } from '../../api/localized';
import type {
  AnsweredSection,
  ServiceAnswer,
  ServiceContent,
  ServiceContentInput,
  ServiceCost,
} from '../../api/service-content';
import { durationParts, type DurationUnit } from '../services/labels';

/** A row's place in the page, kept while other rows come and go. It is never sent. */
interface Keyed {
  readonly key: string;
}
export interface ChannelRow extends Keyed {
  readonly type: string;
  readonly accessURL: string;
  readonly description: string;
  readonly openingHours: string;
}
export interface RequirementRow extends Keyed {
  readonly type: string;
  readonly description: string;
}
export interface DocumentRow extends Keyed {
  /** A code from the list, or `CUSTOM_DOCUMENT` with a `customName`. */
  readonly type: string;
  readonly customName: string;
  readonly description: string;
}
export interface CostRow extends Keyed {
  readonly amount: string;
  readonly description: string;
}
export interface OutputRow extends Keyed {
  readonly type: string;
  readonly name: string;
  readonly description: string;
}
export interface ContactRow extends Keyed {
  readonly purpose: string;
  readonly hasTelephone: string;
  readonly hasEmail: string;
  readonly contactPage: string;
  readonly openingHours: string;
}
export interface LawRow extends Keyed {
  readonly name: string;
  readonly url: string;
}

export interface FormRows {
  readonly hasChannel: readonly ChannelRow[];
  readonly holdsRequirement: readonly RequirementRow[];
  readonly hasInputType: readonly DocumentRow[];
  readonly hasCost: readonly CostRow[];
  readonly produces: readonly OutputRow[];
  readonly contactPoint: readonly ContactRow[];
  readonly hasLegalResource: readonly LawRow[];
}
export type RowSection = keyof FormRows;
type FieldOf<Row> = Row extends Keyed ? Exclude<keyof Row, 'key'> : never;
export type RowField = FieldOf<FormRows[RowSection][number]>;
/** Any section's row, for what treats them alike: every field but its key is text, '' when blank. */
export type FormRow = Keyed & Readonly<Partial<Record<RowField, string>>>;

/** The sections that are a choice of codes or ids. */
export type ChoiceSection = 'hasCompetentAuthority' | 'addressee' | 'spatial' | 'isGroupedBy';

export interface ChosenService {
  readonly id: string;
  readonly name: string;
}

/** Everything the form holds, as typed. Rows hidden by another answer stay, in case that answer was a slip. */
export interface FormValues extends FormRows, Readonly<Record<ChoiceSection, readonly string[]>> {
  readonly name: string;
  readonly description: string;
  readonly processingCount: string;
  readonly processingUnit: DurationUnit;
  readonly relatedService: readonly ChosenService[];
  readonly answers: Readonly<Record<AnsweredSection, ServiceAnswer | null>>;
}

export const CUSTOM_DOCUMENT = 'custom';

const BLANK: { readonly [Section in RowSection]: Omit<FormRows[Section][number], 'key'> } = {
  hasChannel: { type: '', accessURL: '', description: '', openingHours: '' },
  holdsRequirement: { type: '', description: '' },
  hasInputType: { type: '', customName: '', description: '' },
  hasCost: { amount: '', description: '' },
  produces: { type: '', name: '', description: '' },
  contactPoint: { purpose: '', hasTelephone: '', hasEmail: '', contactPage: '', openingHours: '' },
  hasLegalResource: { name: '', url: '' },
};

let made = 0;
const newKey = () => {
  made += 1;
  return `row-${made}`;
};
export const blankRow = (section: RowSection): FormRow => ({ ...BLANK[section], key: newKey() });

const ids = (values: readonly { readonly id: string }[]) => values.map(({ id }) => id);
const typed = (text: LocalizedText | null) => (text ? textOf(text) : '');

/** An amount as someone would type it: "30" or "12.50". */
function amountText(value: number | null): string {
  if (value === null) return '';
  return value.toFixed(Number.isInteger(value) ? 0 : 2);
}

function rowsOf(content: ServiceContent): FormRows {
  return {
    hasChannel: content.hasChannel.map(({ type, sdg, description, openingHours }) => ({
      key: newKey(),
      type: type.id,
      accessURL: sdg.accessURL ?? '',
      description: typed(description),
      openingHours: typed(openingHours),
    })),
    holdsRequirement: content.holdsRequirement.map(({ type, description }) => ({
      key: newKey(),
      type: type.id,
      description: typed(description),
    })),
    hasInputType: content.hasInputType.map(({ type, sdg, description }) => ({
      key: newKey(),
      type: type?.id ?? CUSTOM_DOCUMENT,
      customName: typed(sdg.customName),
      description: typed(description),
    })),
    hasCost: content.hasCost.map(({ hasValue, description }) => ({
      key: newKey(),
      amount: amountText(hasValue),
      description: typed(description),
    })),
    produces: content.produces.map(({ type, name, description }) => ({
      key: newKey(),
      type: type.id,
      name: textOf(name),
      description: typed(description),
    })),
    contactPoint: content.contactPoint.map(({ hasTelephone, hasEmail, contactPage, openingHours, sdg }) => ({
      key: newKey(),
      purpose: typed(sdg.purpose),
      hasTelephone: hasTelephone ?? '',
      hasEmail: hasEmail ?? '',
      contactPage: contactPage ?? '',
      openingHours: typed(openingHours),
    })),
    hasLegalResource: content.hasLegalResource.map(({ name, url }) => ({
      key: newKey(),
      name: textOf(name),
      url: url ?? '',
    })),
  };
}

export function valuesOf(content: ServiceContent): FormValues {
  const duration = content.processingTime === null ? null : durationParts(content.processingTime);
  return {
    ...rowsOf(content),
    name: textOf(content.name),
    description: typed(content.description),
    hasCompetentAuthority: ids(content.hasCompetentAuthority),
    addressee: ids(content.addressee),
    spatial: ids(content.spatial),
    isGroupedBy: ids(content.isGroupedBy),
    processingCount: duration ? String(duration.count) : '',
    processingUnit: duration?.unit ?? 'day',
    relatedService: content.relatedService.map(({ id, name }) => ({ id, name: textOf(name) })),
    answers: content.sdg.answers,
  };
}

const isFilled = ({ key: _key, ...fields }: FormRow) => Object.values(fields).some((value) => value.trim() !== '');
/** A row added and left blank isn't sent. */
const filled = <Row extends FormRow>(rows: readonly Row[]): Row[] => rows.filter(isFilled);
const listed = <Row extends FormRow>(answer: ServiceAnswer | null, rows: readonly Row[]): Row[] =>
  answer === 'listed' ? filled(rows) : [];

/** The rows a save sends, by section: those of an answered one only when its answer lists them. */
export function sentRows(values: FormValues): FormRows {
  const { answers } = values;
  return {
    hasChannel: filled(values.hasChannel),
    holdsRequirement: listed(answers.holdsRequirement, values.holdsRequirement),
    hasInputType: listed(answers.hasInputType, values.hasInputType),
    hasCost: listed(answers.hasCost, values.hasCost),
    produces: filled(values.produces),
    contactPoint: filled(values.contactPoint),
    hasLegalResource: filled(values.hasLegalResource),
  };
}

const orNull = (value: string) => value.trim() || null;

const AMOUNT = /^\$?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;

/** A typed amount in dollars: null when blank, NaN when it isn't one. */
export function amountOf(text: string): number | null {
  const amount = text.trim();
  if (amount === '') return null;
  return AMOUNT.test(amount) ? Number(amount.replaceAll(/[$,]/g, '')) : Number.NaN;
}

const DESIGNATORS: Readonly<Record<DurationUnit, readonly [prefix: string, suffix: string]>> = {
  minute: ['PT', 'M'],
  hour: ['PT', 'H'],
  day: ['P', 'D'],
  week: ['P', 'D'],
  month: ['P', 'M'],
  year: ['P', 'Y'],
};

/** What was entered as an ISO 8601 duration, weeks as days. One that isn't a whole number keeps its text, unsent. */
export function processingTimeOf({
  processingCount,
  processingUnit,
}: Pick<FormValues, 'processingCount' | 'processingUnit'>): string | null {
  const count = processingCount.trim();
  if (count === '') return null;
  const [prefix, suffix] = DESIGNATORS[processingUnit];
  const multiple = processingUnit === 'week' ? 7 : 1;
  const number = /^\d+$/.test(count) ? Number(count) * multiple : count;
  return `${prefix}${number}${suffix}`;
}

const cost = ({ amount, description }: CostRow): ServiceCost => ({
  hasValue: amountOf(amount),
  description: toLocalized(description),
});

const name = (value: string): LocalizedText => ({ en: value.trim() });

/** The whole content, as PUT draft takes it. */
export function toContent(values: FormValues): ServiceContentInput {
  const rows = sentRows(values);
  return {
    name: name(values.name),
    description: toLocalized(values.description),
    hasCompetentAuthority: values.hasCompetentAuthority,
    addressee: values.addressee,
    hasChannel: rows.hasChannel.map(({ type, description, openingHours, accessURL }) => ({
      type,
      description: toLocalized(description),
      openingHours: toLocalized(openingHours),
      sdg: { accessURL: orNull(accessURL) },
    })),
    holdsRequirement: rows.holdsRequirement.map(({ type, description }) => ({
      type,
      description: toLocalized(description),
    })),
    hasInputType: rows.hasInputType.map(({ type, customName, description }) => ({
      type: type === CUSTOM_DOCUMENT ? null : type,
      description: toLocalized(description),
      sdg: { customName: type === CUSTOM_DOCUMENT ? toLocalized(customName) : null },
    })),
    hasCost: rows.hasCost.map(cost),
    processingTime: processingTimeOf(values),
    produces: rows.produces.map((row) => ({
      type: row.type,
      name: name(row.name),
      description: toLocalized(row.description),
    })),
    contactPoint: rows.contactPoint.map(({ purpose, hasTelephone, hasEmail, contactPage, openingHours }) => ({
      hasTelephone: orNull(hasTelephone),
      hasEmail: orNull(hasEmail),
      contactPage: orNull(contactPage),
      openingHours: toLocalized(openingHours),
      sdg: { purpose: toLocalized(purpose) },
    })),
    spatial: values.spatial,
    hasLegalResource: rows.hasLegalResource.map((row) => ({
      name: name(row.name),
      url: orNull(row.url),
    })),
    isGroupedBy: values.isGroupedBy,
    relatedService: ids(values.relatedService),
    sdg: { answers: values.answers },
  };
}

/** Equal for values that save the same, so typing something and taking it back again isn't a change. */
export const fingerprint = (values: FormValues) =>
  JSON.stringify(toContent(values), (_key, value: unknown) => (Number.isNaN(value) ? 'not an amount' : value));
