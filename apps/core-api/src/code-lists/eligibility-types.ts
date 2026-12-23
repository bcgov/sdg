import { code, type CodeList } from './code-list.js';

/** What an eligibility requirement is about. */
export const eligibilityTypes: CodeList = [
  code('age', 'Age'),
  code('residency', 'Residency'),
  code('citizenship-or-immigration-status', 'Citizenship or immigration status'),
  code('income', 'Income'),
  code('health-or-disability', 'Health or disability'),
  code('family-or-relationship', 'Family or relationship'),
  code('employment', 'Employment'),
  code('education', 'Education'),
  code('licence-or-registration', 'Licence or registration'),
  code('proof-of-identity', 'Proof of identity'),
  code('other', 'Other'),
];
