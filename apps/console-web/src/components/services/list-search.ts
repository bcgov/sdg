import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';

import { SERVICE_STATES, type ServiceListQuery } from '../../api/services';
import { STATE_LABELS } from './labels';

/** Search by name, filter by state, sort by name (first) or last update, newest first. */
export const SERVICE_LIST_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  filters: [
    {
      key: 'state',
      label: 'State',
      options: SERVICE_STATES.map((value) => ({ value, label: STATE_LABELS[value] })),
    },
  ],
  sortable: { name: 'asc', updatedAt: 'desc' },
  defaultSort: { column: 'name', direction: 'asc' },
};

export const SERVICES_SEARCH_KEYS = tableParamKeys(SERVICE_LIST_CONFIG);

/** The list as Overview links to it: only the services waiting for review. */
export const WAITING_SEARCH = { state: 'in_review' } as const;
/** Asks only how many are waiting for review, so one row is enough. */
export const WAITING_QUERY: ServiceListQuery = { limit: 1, offset: 0, ...WAITING_SEARCH };

export function serviceListQuery(state: TableState): ServiceListQuery {
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    state: state.filters['state'],
    sort: state.sort?.column,
    order: state.sort?.direction,
  };
}
