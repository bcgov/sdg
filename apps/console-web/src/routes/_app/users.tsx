import { createFileRoute } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { USERS_SEARCH_KEYS } from '../../components/users/use-people-list';
import { UsersPage } from '../../components/users/users-page';

export const Route = createFileRoute('/_app/users')({
  staticData: { title: 'Users' },
  // The list shown (`kind`) and its search, sort and page, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, USERS_SEARCH_KEYS),
  component: UsersPage,
});
