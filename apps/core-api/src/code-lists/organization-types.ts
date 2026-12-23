import { code, type CodeList } from './code-list.js';

/** Types of public organization. */
export const organizationTypes: CodeList = [
  code('ministry', 'Ministry'),
  code('central-agency', 'Central agency'),
  code('crown-corporation', 'Crown corporation'),
  code('regulatory-agency', 'Regulatory agency'),
  code('office-of-the-legislature', 'Office of the Legislature'),
  code('health-authority', 'Health authority'),
  code('federal', 'Federal organization'),
  code('local-government', 'Local government'),
  code('other', 'Other public organization'),
];
