import type { NewServiceVersion, ServiceConceptProperty } from '@repo/database';

import { toCoded, type CodeList } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import type { NewServiceParts, StoredVersion } from './service-content.js';
import type { ServiceContent, ServiceContentBody } from './service-content.schemas.js';
import type { ServiceGuide } from './services.shared.schemas.js';

/** The list behind each property that holds codes. */
export const CONCEPT_LISTS: Readonly<Record<ServiceConceptProperty, CodeList>> = {
  addressee: CODE_LISTS.audiences,
  spatial: CODE_LISTS.regions,
  isGroupedBy: CODE_LISTS.events,
};

type StoredParts = StoredVersion['parts'];

const toOrganization = ({ organizationId, name, homepage, retired }: StoredParts['organizations'][number]) => ({
  id: organizationId,
  prefLabel: name,
  homepage,
  retired,
});

const toChannel = ({ type, description, openingHours, accessUrl }: StoredParts['channels'][number]) => ({
  type: toCoded(CODE_LISTS.accessTypes, type),
  description,
  openingHours,
  sdg: { accessURL: accessUrl },
});

const toContactPoint = ({ purpose, telephone, email, contactPage, openingHours }: StoredParts['contacts'][number]) => ({
  hasTelephone: telephone,
  hasEmail: email,
  contactPage,
  openingHours,
  sdg: { purpose },
});

/** A stored version's content under the names of CPSV-AP's PublicService, with SDG's additions under `sdg` (KTD7). */
export function toServiceContent({ version, parts }: Pick<StoredVersion, 'version' | 'parts'>): ServiceContent {
  const concepts = (property: ServiceConceptProperty) =>
    parts.concepts.filter((row) => row.property === property).map((row) => toCoded(CONCEPT_LISTS[property], row.code));
  return {
    name: version.name,
    description: version.description,
    hasCompetentAuthority: parts.organizations.map(toOrganization),
    addressee: concepts('addressee'),
    spatial: concepts('spatial'),
    isGroupedBy: concepts('isGroupedBy'),
    hasChannel: parts.channels.map(toChannel),
    holdsRequirement: parts.requirements.map(({ type, description }) => ({
      type: toCoded(CODE_LISTS.eligibilityTypes, type),
      description,
    })),
    hasInputType: parts.documents.map(({ type, customName, description }) => ({
      type: type === null ? null : toCoded(CODE_LISTS.documentTypes, type),
      description,
      sdg: { customName },
    })),
    hasCost: parts.costs.map(({ value, description }) => ({ hasValue: value, currency: 'CAD', description })),
    processingTime: version.processingTime,
    produces: parts.outputs.map(({ type, name, description }) => ({
      type: toCoded(CODE_LISTS.resultTypes, type),
      name,
      description,
    })),
    contactPoint: parts.contacts.map(toContactPoint),
    hasLegalResource: parts.legalResources,
    relatedService: parts.related.map(({ relatedServiceId, name, available }) => ({
      id: relatedServiceId,
      name,
      available,
    })),
    sdg: {
      answers: {
        holdsRequirement: version.eligibilityAnswer,
        hasInputType: version.documentsAnswer,
        hasCost: version.costAnswer,
      },
    },
  };
}

/**
 * A published version as residents get it: each property named here, so that nothing added for staff reaches the portal
 * by itself, and only the related services they can open (R30).
 */
export function toServiceGuide(stored: StoredVersion): ServiceGuide {
  const content = toServiceContent(stored);
  return {
    id: stored.version.serviceId,
    name: content.name,
    description: content.description,
    hasCompetentAuthority: content.hasCompetentAuthority.map(({ id, prefLabel, homepage }) => ({
      id,
      prefLabel,
      homepage,
    })),
    addressee: content.addressee,
    spatial: content.spatial,
    isGroupedBy: content.isGroupedBy,
    hasChannel: content.hasChannel,
    holdsRequirement: content.holdsRequirement,
    hasInputType: content.hasInputType,
    hasCost: content.hasCost,
    processingTime: content.processingTime,
    produces: content.produces,
    contactPoint: content.contactPoint,
    hasLegalResource: content.hasLegalResource,
    relatedService: content.relatedService.filter(({ available }) => available).map(({ id, name }) => ({ id, name })),
    sdg: content.sdg,
  };
}

/** A version's own columns that hold content. */
export type ServiceContentColumns = Required<
  Pick<
    NewServiceVersion,
    'name' | 'description' | 'processingTime' | 'eligibilityAnswer' | 'documentsAnswer' | 'costAnswer'
  >
>;

/** The version's columns for a save's content. */
export function toContentColumns({ sdg, ...content }: ServiceContentBody): ServiceContentColumns {
  return {
    name: content.name,
    description: content.description,
    processingTime: content.processingTime,
    eligibilityAnswer: sdg.answers.holdsRequirement,
    documentsAnswer: sdg.answers.hasInputType,
    costAnswer: sdg.answers.hasCost,
  };
}

/** The rows of the version's repeating sections for a save's content. */
export function toServiceParts(content: ServiceContentBody): NewServiceParts {
  const concepts = (property: ServiceConceptProperty) => content[property].map((code) => ({ property, code }));
  return {
    organizations: content.hasCompetentAuthority.map((organizationId) => ({ organizationId })),
    concepts: [...concepts('addressee'), ...concepts('spatial'), ...concepts('isGroupedBy')],
    channels: content.hasChannel.map(({ sdg, ...channel }) => ({ ...channel, accessUrl: sdg.accessURL })),
    requirements: content.holdsRequirement,
    documents: content.hasInputType.map(({ sdg, ...document }) => ({ ...document, customName: sdg.customName })),
    costs: content.hasCost.map(({ hasValue, description }) => ({ value: hasValue, description })),
    outputs: content.produces,
    contacts: content.contactPoint.map(({ hasTelephone, hasEmail, sdg, ...contact }) => ({
      ...contact,
      purpose: sdg.purpose,
      telephone: hasTelephone,
      email: hasEmail,
    })),
    legalResources: content.hasLegalResource,
    related: content.relatedService.map((relatedServiceId) => ({ relatedServiceId })),
  };
}
