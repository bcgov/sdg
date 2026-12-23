import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';

import type { ListEntry } from '../../api/code-lists';
import { textOf } from '../../api/localized';
import type { OrganizationListQuery } from '../../api/organizations';

const TYPE_KEY = 'type';
const STATUS_KEY = 'status';

/**
 * The list's search, type and status filters and sort, by name first. Until the types load, `chosenType` (the
 * address's) is the only one offered: a value the config doesn't know is dropped from the address.
 */
export function organizationListConfig(
  types: readonly ListEntry[] | undefined,
  chosenType: string | undefined,
): TableConfig {
  const chosen = chosenType === undefined ? [] : [{ value: chosenType, label: chosenType }];
  return {
    mode: 'numbered',
    search: true,
    filters: [
      {
        key: TYPE_KEY,
        label: 'Type',
        options: types?.map(({ id, prefLabel }) => ({ value: id, label: textOf(prefLabel) })) ?? chosen,
      },
      {
        key: STATUS_KEY,
        label: 'Status',
        options: [
          { value: 'current', label: 'Current' },
          { value: 'retired', label: 'Retired' },
        ],
      },
    ],
    sortable: { name: 'asc', classification: 'asc' },
    defaultSort: { column: 'name', direction: 'asc' },
  };
}

export const ORGANIZATIONS_SEARCH_KEYS = tableParamKeys(organizationListConfig(undefined, undefined));

/** The `retired` param for each status; no status shows them all. */
const RETIRED = { current: 'false', retired: 'true' } as const;

export function organizationListQuery(state: TableState): OrganizationListQuery {
  const status = state.filters[STATUS_KEY];
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    retired: status === 'current' || status === 'retired' ? RETIRED[status] : 'all',
    classification: state.filters[TYPE_KEY],
    sort: state.sort?.column,
    order: state.sort?.direction,
  };
}
