import { createFileRoute } from '@tanstack/react-router';

import { AdminsPage } from '../../components/admins/admins-page';
import { ADMIN_LIST_KEYS } from '../../components/admins/use-admins';
import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';

export const Route = createFileRoute('/_app/admins')({
  staticData: { title: 'Console admins' },
  // The list's search, sort and page as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, ADMIN_LIST_KEYS),
  component: AdminsPage,
});
