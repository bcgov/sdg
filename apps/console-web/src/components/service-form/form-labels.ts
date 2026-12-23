import type { AnsweredSection, ServiceAnswer } from '../../api/service-content';
import { type GuideSection, SECTION_LABELS } from '../services/labels';
import type { RowField, RowSection } from './form-values';

export type FormSection = 'name' | GuideSection;

/** The form's sections in R7's order, and whether a service needs each one to be published. */
export const FORM_SECTIONS: readonly { readonly id: FormSection; readonly isRequired: boolean }[] = [
  { id: 'name', isRequired: true },
  { id: 'description', isRequired: true },
  { id: 'hasCompetentAuthority', isRequired: true },
  { id: 'addressee', isRequired: true },
  { id: 'hasChannel', isRequired: true },
  { id: 'holdsRequirement', isRequired: true },
  { id: 'hasInputType', isRequired: true },
  { id: 'hasCost', isRequired: true },
  { id: 'processingTime', isRequired: false },
  { id: 'produces', isRequired: false },
  { id: 'contactPoint', isRequired: false },
  { id: 'spatial', isRequired: false },
  { id: 'hasLegalResource', isRequired: false },
  { id: 'isGroupedBy', isRequired: false },
  { id: 'relatedService', isRequired: false },
];

export const sectionLabel = (id: FormSection) => (id === 'name' ? 'Name' : SECTION_LABELS[id]);

/** One row of each section that has rows, as its heading, buttons and errors name it. */
export const ROW_NAMES: Readonly<Record<RowSection, string>> = {
  hasChannel: 'Way to access it',
  holdsRequirement: 'Requirement',
  hasInputType: 'Document',
  hasCost: 'Cost',
  produces: 'Result',
  contactPoint: 'Contact',
  hasLegalResource: 'Law',
};

/** Every field of a section's row in the page's order, with its label. */
export const ROW_FIELDS: Readonly<Record<RowSection, readonly (readonly [RowField, string])[]>> = {
  hasChannel: [
    ['type', 'Type'],
    ['accessURL', 'Web address'],
    ['description', 'Details'],
    ['openingHours', 'Hours'],
  ],
  holdsRequirement: [
    ['type', 'Type'],
    ['description', 'Details'],
  ],
  hasInputType: [
    ['type', 'Document'],
    ['customName', 'Name of the document'],
    ['description', 'Details'],
  ],
  hasCost: [
    ['amount', 'Amount in Canadian dollars'],
    ['description', 'Details'],
  ],
  produces: [
    ['type', 'Type'],
    ['name', 'Name'],
    ['description', 'Details'],
  ],
  contactPoint: [
    ['purpose', 'What it’s for'],
    ['hasTelephone', 'Phone'],
    ['hasEmail', 'Email'],
    ['contactPage', 'Contact page'],
    ['openingHours', 'Hours'],
  ],
  hasLegalResource: [
    ['name', 'Name'],
    ['url', 'Web address'],
  ],
};

export const fieldLabel = (section: RowSection, field: RowField): string =>
  ROW_FIELDS[section].find(([known]) => known === field)?.[1] ?? field;

/** The three answers each of these sections opens with (R9). */
export const ANSWERS: Readonly<Record<AnsweredSection, readonly (readonly [ServiceAnswer, string])[]>> = {
  holdsRequirement: [
    ['listed', 'There are requirements'],
    ['none', 'There are no requirements'],
    ['depends', 'It depends on what someone uses it for'],
  ],
  hasInputType: [
    ['listed', 'Documents are needed'],
    ['none', 'No documents are needed'],
    ['depends', 'It depends on what someone uses it for'],
  ],
  hasCost: [
    ['listed', 'There is a cost'],
    ['none', 'There is no cost'],
    ['depends', 'It depends on what someone uses it for'],
  ],
};

export const FORMAT_HINT = 'Leave a blank line to start a paragraph. Start a line with “- ” to make it a list item.';
export const HTTPS_HINT = 'Starts with https://';
