import type { ServiceContent } from '../../api/service-content';
import type { ConsoleService, OpenState, ServiceEvent, ServiceState, ServiceVersion } from '../../api/services';

export const STATE_LABELS: Readonly<Record<ServiceState, string>> = {
  draft: 'Draft',
  returned: 'Returned',
  in_review: 'In review',
  published: 'Published',
  unpublished: 'Unpublished',
};

/** What each section of a guide after its name is called. */
export const SECTION_LABELS = {
  hasCompetentAuthority: 'Responsible organizations',
  description: 'Description',
  addressee: 'Who it’s for',
  holdsRequirement: 'Eligibility',
  hasCost: 'Cost',
  hasInputType: 'Documents needed',
  hasChannel: 'Ways to access it',
  processingTime: 'Processing time',
  produces: 'What you receive',
  contactPoint: 'Contact',
  spatial: 'Where it’s available',
  hasLegalResource: 'Legislation',
  isGroupedBy: 'Life or business events',
  relatedService: 'Related services',
} as const satisfies Partial<Record<keyof ServiceContent, string>>;

export type GuideSection = keyof typeof SECTION_LABELS;

/** Where the open version stands: a draft with a reviewer's comment was returned. */
export function openStateOf(open: ServiceVersion | null): OpenState | null {
  if (!open) return null;
  if (open.state === 'in_review') return 'in_review';
  return open.returnComment === null ? 'draft' : 'returned';
}

/** The version people are working on, or the published one when nobody is. core-api always answers one of them. */
export const currentVersion = ({ open, published }: ConsoleService) => open ?? published;

const EVENT_TEXT: Readonly<Record<Exclude<ServiceEvent['kind'], 'returned' | 'moved'>, string>> = {
  created: 'Created',
  imported: 'Imported',
  'draft-started': 'Started a new draft',
  submitted: 'Submitted for review',
  withdrawn: 'Withdrawn from review',
  published: 'Published',
  unpublished: 'Unpublished',
  republished: 'Published again',
  'draft-discarded': 'Discarded the draft',
  deleted: 'Deleted',
};

/** What a step in the history says happened. */
export function eventText({ kind, reason, before, after }: ServiceEvent): string {
  if (kind === 'returned') return reason ? `Returned: “${reason}”` : 'Returned';
  if (kind === 'moved') return `Moved from ${before ?? 'another workspace'} to ${after ?? 'another workspace'}`;
  return EVENT_TEXT[kind];
}

/** Each unit an ISO 8601 duration here can have: a time's follow a `T`, so `PT5M` is minutes and `P5M` months. */
const DURATION_UNITS: Readonly<Record<string, string>> = {
  TM: 'minute',
  TH: 'hour',
  D: 'day',
  M: 'month',
  Y: 'year',
};

/** A processing time in words, e.g. "10 days"; whole weeks, which are saved as days, read as weeks. */
export function durationText(duration: string): string {
  const [, time = '', digits = '', letter = ''] = /^P(T?)(\d+)([DMYH])$/.exec(duration) ?? [];
  const unit = DURATION_UNITS[time + letter];
  if (!unit) return duration;
  const count = Number(digits);
  const [value, shown] = unit === 'day' && count % 7 === 0 ? [count / 7, 'week'] : [count, unit];
  return new Intl.NumberFormat('en-CA', { style: 'unit', unit: shown, unitDisplay: 'long' }).format(value);
}

const dollars = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
export const costText = (amount: number) => dollars.format(amount);
