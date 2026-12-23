import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { isLocalizedText, isObject, type LocalizedText, SERVICES_PATH } from './services';

/** A value from one of the B.C. lists: its code and its label. */
export interface Coded {
  readonly id: string;
  readonly prefLabel: LocalizedText;
}

/** What staff answered for eligibility, documents and cost: the rows listed, none, or that it depends (R9). */
export type Answer = 'listed' | 'none' | 'depends';

export interface Organization extends Coded {
  readonly homepage: string | null;
}

/** A way to access the service. */
export interface Channel {
  readonly type: Coded;
  readonly description: LocalizedText | null;
  readonly openingHours: LocalizedText | null;
  readonly sdg: { readonly accessURL: string | null };
}

export interface Requirement {
  readonly type: Coded;
  readonly description: LocalizedText | null;
}

/** A document needed: one of the listed `type`s, or else a custom one with its own name. */
export interface DocumentNeeded {
  readonly type: Coded | null;
  readonly description: LocalizedText | null;
  readonly sdg: { readonly customName: LocalizedText | null };
}

/** An amount, a description, or both. */
export interface Cost {
  readonly hasValue: number | null;
  readonly currency: 'CAD';
  readonly description: LocalizedText | null;
}

export interface Output {
  readonly type: Coded;
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
}

export interface ContactPoint {
  readonly hasTelephone: string | null;
  readonly hasEmail: string | null;
  readonly contactPage: string | null;
  readonly openingHours: LocalizedText | null;
  /** What the contact is for, e.g. "Claims". */
  readonly sdg: { readonly purpose: LocalizedText | null };
}

export interface LegalResource {
  readonly name: LocalizedText;
  readonly url: string | null;
}

/** A published service's guide, in CPSV-AP's terms, with SDG's additions under `sdg`. */
export interface ServiceGuide {
  readonly id: string;
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
  readonly hasCompetentAuthority: readonly Organization[];
  readonly addressee: readonly Coded[];
  readonly spatial: readonly Coded[];
  /** Life or business events. */
  readonly isGroupedBy: readonly Coded[];
  readonly hasChannel: readonly Channel[];
  readonly holdsRequirement: readonly Requirement[];
  readonly hasInputType: readonly DocumentNeeded[];
  readonly hasCost: readonly Cost[];
  /** An ISO 8601 duration in one unit, e.g. `P10D`; weeks are days. */
  readonly processingTime: string | null;
  readonly produces: readonly Output[];
  readonly contactPoint: readonly ContactPoint[];
  readonly hasLegalResource: readonly LegalResource[];
  readonly relatedService: readonly { readonly id: string; readonly name: LocalizedText }[];
  readonly sdg: {
    readonly answers: Readonly<Record<'holdsRequirement' | 'hasInputType' | 'hasCost', Answer | null>>;
  };
}

const LISTS = [
  'hasCompetentAuthority',
  'addressee',
  'spatial',
  'isGroupedBy',
  'hasChannel',
  'holdsRequirement',
  'hasInputType',
  'hasCost',
  'produces',
  'contactPoint',
  'hasLegalResource',
  'relatedService',
] as const satisfies readonly (keyof ServiceGuide)[];

/** Checks what tells a guide from another body, not each row: core-api validates those as it answers. */
const isServiceGuide = (value: unknown): value is ServiceGuide =>
  isObject(value) &&
  typeof value['id'] === 'string' &&
  isLocalizedText(value['name']) &&
  LISTS.every((list) => Array.isArray(value[list])) &&
  isObject(value['sdg']) &&
  isObject(value['sdg']['answers']);

/** Rejects with a `not-found` `ApiError` for a service that isn't published, just as for one that never existed (R30). */
export async function fetchServiceGuide(id: string): Promise<ServiceGuide> {
  const body = await apiRequest(`${SERVICES_PATH}/${encodeURIComponent(id)}`, { needsSession: false });
  if (!isServiceGuide(body)) throw new Error(`GET ${SERVICES_PATH}/:serviceId returned an unexpected body`);
  return body;
}

export const serviceGuideQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ['shared', 'services', 'guide', id] as const,
    queryFn: () => fetchServiceGuide(id),
    // A missing guide is Not Found at once, and any other failure offers Retry.
    retry: false,
  });
