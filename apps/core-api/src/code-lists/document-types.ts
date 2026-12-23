import { code, type CodeList } from './code-list.js';

/** Documents many services ask for; a service can also add its own (R11). */
export const documentTypes: CodeList = [
  code('bc-services-card', 'BC Services Card'),
  code('drivers-licence', "Driver's licence"),
  code('passport', 'Passport'),
  code('birth-certificate', 'Birth certificate'),
  code('permanent-resident-card', 'Permanent resident card'),
  code('proof-of-address', 'Proof of address'),
  code('proof-of-income', 'Proof of income'),
  code('notice-of-assessment', 'Notice of assessment'),
  code('social-insurance-number', 'Social Insurance Number'),
  code('personal-health-number', 'Personal Health Number'),
  code('medical-form', 'Medical form'),
  code('proof-of-enrolment', 'Proof of enrolment'),
];
