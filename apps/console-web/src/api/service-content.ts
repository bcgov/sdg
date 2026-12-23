import { type Coded, isCoded, isLocalizedText, isNullableLocalizedText, type LocalizedText } from './localized';
import { isNullableString, isObject, isString, oneOf } from './shapes';

/** What staff answered for eligibility, documents and cost; null until they have (R9). */
export type ServiceAnswer = 'listed' | 'none' | 'depends';

export interface ServiceOrganization {
  readonly id: string;
  readonly prefLabel: LocalizedText;
  readonly homepage: string | null;
  readonly retired: boolean;
}

export interface ServiceChannel {
  readonly type: Coded;
  readonly description: LocalizedText | null;
  readonly openingHours: LocalizedText | null;
  readonly sdg: { readonly accessURL: string | null };
}

export interface ServiceRequirement {
  readonly type: Coded;
  readonly description: LocalizedText | null;
}

/** A document from the B.C. list (`type`), or one only this service names (`sdg.customName`). */
export interface ServiceDocument {
  readonly type: Coded | null;
  readonly description: LocalizedText | null;
  readonly sdg: { readonly customName: LocalizedText | null };
}

export interface ServiceCost {
  /** Canadian dollars. */
  readonly hasValue: number | null;
  readonly description: LocalizedText | null;
}

export interface ServiceOutput {
  readonly type: Coded;
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
}

export interface ServiceContact {
  readonly hasTelephone: string | null;
  readonly hasEmail: string | null;
  readonly contactPage: string | null;
  readonly openingHours: LocalizedText | null;
  /** What the contact is for; each has one when there are several. */
  readonly sdg: { readonly purpose: LocalizedText | null };
}

export interface ServiceLegalResource {
  readonly name: LocalizedText;
  readonly url: string | null;
}

export interface RelatedService {
  readonly id: string;
  readonly name: LocalizedText;
  /** False while residents can't open it. */
  readonly available: boolean;
}

/** A guide's content as core-api answers it: CPSV-AP's PublicService terms, SDG's additions under `sdg`. */
export interface ServiceContent {
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
  readonly hasCompetentAuthority: readonly ServiceOrganization[];
  readonly addressee: readonly Coded[];
  readonly hasChannel: readonly ServiceChannel[];
  readonly holdsRequirement: readonly ServiceRequirement[];
  readonly hasInputType: readonly ServiceDocument[];
  readonly hasCost: readonly ServiceCost[];
  /** An ISO 8601 duration of one unit, e.g. `P10D`. */
  readonly processingTime: string | null;
  readonly produces: readonly ServiceOutput[];
  readonly contactPoint: readonly ServiceContact[];
  readonly spatial: readonly Coded[];
  readonly hasLegalResource: readonly ServiceLegalResource[];
  readonly isGroupedBy: readonly Coded[];
  readonly relatedService: readonly RelatedService[];
  readonly sdg: {
    readonly answers: {
      readonly holdsRequirement: ServiceAnswer | null;
      readonly hasInputType: ServiceAnswer | null;
      readonly hasCost: ServiceAnswer | null;
    };
  };
}

/** The sections whose rows count only when their answer is `listed`. */
export type AnsweredSection = keyof ServiceContent['sdg']['answers'];

/** A draft's whole content as a save sends it: codes and ids where a response has labels and names. */
export interface ServiceContentInput {
  readonly name: LocalizedText;
  readonly description: LocalizedText | null;
  readonly hasCompetentAuthority: readonly string[];
  readonly addressee: readonly string[];
  readonly hasChannel: readonly (Omit<ServiceChannel, 'type'> & { readonly type: string })[];
  readonly holdsRequirement: readonly (Omit<ServiceRequirement, 'type'> & { readonly type: string })[];
  readonly hasInputType: readonly (Omit<ServiceDocument, 'type'> & { readonly type: string | null })[];
  readonly hasCost: readonly ServiceCost[];
  readonly processingTime: string | null;
  readonly produces: readonly (Omit<ServiceOutput, 'type'> & { readonly type: string })[];
  readonly contactPoint: readonly ServiceContact[];
  readonly spatial: readonly string[];
  readonly hasLegalResource: readonly ServiceLegalResource[];
  readonly isGroupedBy: readonly string[];
  readonly relatedService: readonly string[];
  readonly sdg: ServiceContent['sdg'];
}

const isListOf = (value: unknown, isItem: (item: unknown) => boolean) => Array.isArray(value) && value.every(isItem);

const isAnswer = (value: unknown) => oneOf(['listed', 'none', 'depends', null], value);

const isOrganization = (value: unknown) =>
  isCoded(value) && isObject(value) && isNullableString(value['homepage']) && typeof value['retired'] === 'boolean';

const isChannel = (value: unknown) =>
  isObject(value) &&
  isCoded(value['type']) &&
  isNullableLocalizedText(value['description']) &&
  isNullableLocalizedText(value['openingHours']) &&
  isObject(value['sdg']) &&
  isNullableString(value['sdg']['accessURL']);

const isRequirement = (value: unknown) =>
  isObject(value) && isCoded(value['type']) && isNullableLocalizedText(value['description']);

const isDocument = (value: unknown) =>
  isObject(value) &&
  (value['type'] === null || isCoded(value['type'])) &&
  isNullableLocalizedText(value['description']) &&
  isObject(value['sdg']) &&
  isNullableLocalizedText(value['sdg']['customName']);

const isCost = (value: unknown) =>
  isObject(value) &&
  (value['hasValue'] === null || typeof value['hasValue'] === 'number') &&
  isNullableLocalizedText(value['description']);

const isOutput = (value: unknown) =>
  isObject(value) &&
  isCoded(value['type']) &&
  isLocalizedText(value['name']) &&
  isNullableLocalizedText(value['description']);

const isContact = (value: unknown) =>
  isObject(value) &&
  isNullableString(value['hasTelephone']) &&
  isNullableString(value['hasEmail']) &&
  isNullableString(value['contactPage']) &&
  isNullableLocalizedText(value['openingHours']) &&
  isObject(value['sdg']) &&
  isNullableLocalizedText(value['sdg']['purpose']);

const isLegalResource = (value: unknown) =>
  isObject(value) && isLocalizedText(value['name']) && isNullableString(value['url']);

const isRelatedService = (value: unknown) =>
  isObject(value) && isString(value['id']) && isLocalizedText(value['name']) && typeof value['available'] === 'boolean';

const isAnswers = (value: unknown) =>
  isObject(value) &&
  isObject(value['answers']) &&
  isAnswer(value['answers']['holdsRequirement']) &&
  isAnswer(value['answers']['hasInputType']) &&
  isAnswer(value['answers']['hasCost']);

export const isServiceContent = (value: unknown): value is ServiceContent =>
  isObject(value) &&
  isLocalizedText(value['name']) &&
  isNullableLocalizedText(value['description']) &&
  isListOf(value['hasCompetentAuthority'], isOrganization) &&
  isListOf(value['addressee'], isCoded) &&
  isListOf(value['hasChannel'], isChannel) &&
  isListOf(value['holdsRequirement'], isRequirement) &&
  isListOf(value['hasInputType'], isDocument) &&
  isListOf(value['hasCost'], isCost) &&
  isNullableString(value['processingTime']) &&
  isListOf(value['produces'], isOutput) &&
  isListOf(value['contactPoint'], isContact) &&
  isListOf(value['spatial'], isCoded) &&
  isListOf(value['hasLegalResource'], isLegalResource) &&
  isListOf(value['isGroupedBy'], isCoded) &&
  isListOf(value['relatedService'], isRelatedService) &&
  isAnswers(value['sdg']);
