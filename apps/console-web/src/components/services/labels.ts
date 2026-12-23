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
  if (kind === 'imported' && reason) return `Imported: ${reason}`;
  if (kind === 'moved') return `Moved from ${before ?? 'another workspace'} to ${after ?? 'another workspace'}`;
  return EVENT_TEXT[kind];
}

/** The units a processing time is shown and entered in, by Intl's names. */
export const DURATION_UNITS = ['minute', 'hour', 'day', 'week', 'month', 'year'] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

/** Each unit an ISO 8601 duration here can have: a time's follow a `T`, so `PT5M` is minutes and `P5M` months. */
const ISO_UNITS: Readonly<Record<string, DurationUnit>> = {
  TM: 'minute',
  TH: 'hour',
  D: 'day',
  M: 'month',
  Y: 'year',
};

/** A saved processing time's number and unit; whole weeks, which are saved as days, are weeks. */
export function durationParts(duration: string): { count: number; unit: DurationUnit } | null {
  const [, time = '', digits = '', letter = ''] = /^P(T?)(\d+)([DMYH])$/.exec(duration) ?? [];
  const unit = ISO_UNITS[time + letter];
  if (!unit) return null;
  const count = Number(digits);
  return unit === 'day' && count % 7 === 0 ? { count: count / 7, unit: 'week' } : { count, unit };
}

/** A processing time in words, e.g. "10 days". */
export function durationText(duration: string): string {
  const parts = durationParts(duration);
  if (!parts) return duration;
  const { count, unit } = parts;
  return new Intl.NumberFormat('en-CA', { style: 'unit', unit, unitDisplay: 'long' }).format(count);
}

const dollars = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
export const costText = (amount: number) => (amount === 0 ? 'Free' : dollars.format(amount));
