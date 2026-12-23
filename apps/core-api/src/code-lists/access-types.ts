import { code, type CodeList } from './code-list.js';

/** Ways to access a service. */
export const accessTypes: CodeList = [
  code('online', 'Online'),
  code('mobile-app', 'Mobile app'),
  code('phone', 'Phone'),
  code('email', 'Email'),
  code('in-person', 'In person'),
  code('mail', 'Mail'),
];
