import { code, type CodeList } from './code-list.js';

/** What a resident receives from a service. */
export const resultTypes: CodeList = [
  code('licence', 'Licence'),
  code('permit', 'Permit'),
  code('certificate', 'Certificate'),
  code('registration', 'Registration'),
  code('payment-or-benefit', 'Payment or benefit'),
  code('appointment', 'Appointment'),
  code('decision', 'Decision'),
  code('record-or-document', 'Record or document'),
  code('information', 'Information'),
];
