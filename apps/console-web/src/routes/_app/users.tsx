import { createFileRoute } from '@tanstack/react-router';

import { stringParams, type StringSearch } from '../../components/feature-flags/table-search';
import { USERS_SEARCH_KEYS } from '../../components/users/use-people-list';
import { UsersPage } from '../../components/users/users-page';

export const Route = createFileRoute('/_app/users')({
  staticData: {
    title: 'Users',
    description: 'Everyone who has signed in to the console or the portal, and the roles they hold.',
  },
  // The list shown (`kind`) and its search, sort and page, as plain strings.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search, USERS_SEARCH_KEYS),
  component: UsersPage,
});
