import { accessTypes } from './access-types.js';
import { audiences } from './audiences.js';
import { documentTypes } from './document-types.js';
import { eligibilityTypes } from './eligibility-types.js';
import { events } from './events.js';
import { organizationTypes } from './organization-types.js';
import { regions } from './regions.js';
import { resultTypes } from './result-types.js';

/** Every B.C. list by the name the API gives it. Only a release changes them (R3). */
export const CODE_LISTS = {
  regions,
  audiences,
  accessTypes,
  eligibilityTypes,
  documentTypes,
  resultTypes,
  events,
  organizationTypes,
} as const;
