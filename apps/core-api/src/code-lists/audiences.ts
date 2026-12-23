import { code, type CodeList } from './code-list.js';

/** Who a service is for. */
export const audiences: CodeList = [
  code('everyone', 'Everyone'),
  code('children-and-youth', 'Children and youth'),
  code('students', 'Students'),
  code('parents-and-caregivers', 'Parents and caregivers'),
  code('seniors', 'Seniors'),
  code('workers-and-job-seekers', 'Workers and job seekers'),
  code('newcomers-to-bc', 'Newcomers to B.C.'),
  code('indigenous-peoples', 'Indigenous Peoples'),
  code('people-with-disabilities', 'People with disabilities'),
  code('visitors', 'Visitors'),
  code('businesses', 'Businesses'),
  code('non-profit-organizations', 'Non-profit organizations'),
];
