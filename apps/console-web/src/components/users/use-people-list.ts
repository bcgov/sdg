import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { listPeople, PERSON_LIST_KINDS, type PersonListKind, type PersonListQuery } from '../../api/people';
import { stringParams, type StringSearch } from '../feature-flags/table-search';
import { roleKeys } from '../role-history/use-role-history';

/** Both lists: search by name or email, sortable by name (first), email or latest sign-in, newest first. */
export const PEOPLE_LIST_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  sortable: { displayName: 'asc', email: 'asc', lastSignInAt: 'desc' },
  defaultSort: { column: 'displayName', direction: 'asc' },
};

/** The URL's `kind` names the portal list; the console list, the default, leaves it out. */
const KIND_KEY = 'kind';

export const USERS_SEARCH_KEYS = [KIND_KEY, ...tableParamKeys(PEOPLE_LIST_CONFIG)];

const isKind = (value: unknown): value is PersonListKind => (PERSON_LIST_KINDS as readonly unknown[]).includes(value);

/** The list `search` shows: the console's unless it names another. */
export function peopleKind(search: StringSearch): PersonListKind {
  const kind = search[KIND_KEY];
  return isKind(kind) ? kind : 'console';
}

/** `search` showing `kind`'s list from its first page, keeping the search and sort. */
export function withKind(search: StringSearch, kind: unknown): Record<string, string> | undefined {
  if (!isKind(kind)) return undefined;
  const { [KIND_KEY]: _kind, page: _page, ...rest } = stringParams(search);
  return kind === 'console' ? rest : { ...rest, [KIND_KEY]: kind };
}

/** core-api's sort column for each sortable column id. */
const SORT_COLUMNS: Readonly<Record<string, string>> = {
  displayName: 'name',
  email: 'email',
  lastSignInAt: 'lastSignIn',
};

export function peopleListQuery(kind: PersonListKind, state: TableState): PersonListQuery {
  return {
    kind,
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    sort: state.sort ? SORT_COLUMNS[state.sort.column] : undefined,
    order: state.sort?.direction,
  };
}

/** One page of a list; the previous page stays on screen while the next loads. A role change refetches it. */
export function usePeopleList(query: PersonListQuery) {
  return useQuery({
    queryKey: roleKeys.people(query),
    queryFn: () => listPeople(query),
    placeholderData: keepPreviousData,
  });
}
