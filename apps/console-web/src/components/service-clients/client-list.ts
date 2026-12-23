import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';

import type { ServiceClient } from '../../api/service-clients';

/** The service accounts: search by client id or display name, a status filter, and every column sortable. */
export const CLIENT_LIST_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  filters: [
    {
      key: 'enabled',
      label: 'Status',
      options: [
        { value: 'true', label: 'Enabled' },
        { value: 'false', label: 'Disabled' },
      ],
    },
  ],
  sortable: { clientId: 'asc', displayName: 'asc', enabled: 'desc' },
  defaultSort: { column: 'clientId', direction: 'asc' },
};
export const CLIENT_LIST_KEYS = tableParamKeys(CLIENT_LIST_CONFIG);

export const statusLabel = (enabled: boolean) => (enabled ? 'Enabled' : 'Disabled');

type SortKey = 'clientId' | 'displayName' | 'enabled';
const SORT_VALUES: Readonly<Record<SortKey, (client: ServiceClient) => string>> = {
  clientId: (client) => client.clientId,
  displayName: (client) => client.displayName,
  // Disabled before enabled, so descending (the column's first direction) lists the enabled ones first.
  enabled: (client) => (client.enabled ? '1' : '0'),
};
const isSortKey = (column: string): column is SortKey => Object.hasOwn(SORT_VALUES, column);

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function matches(client: ServiceClient, { search, filters }: TableState): boolean {
  const text = search.toLowerCase();
  if (text && !`${client.clientId}\n${client.displayName}`.toLowerCase().includes(text)) return false;
  return filters['enabled'] === undefined || String(client.enabled) === filters['enabled'];
}

/**
 * One page of the clients, which core-api sends all at once: searched, filtered and sorted here, ties broken by client
 * id, and a page past the end clamped to the last one, as core-api's numbered lists do.
 */
export function clientsPage(clients: readonly ServiceClient[], state: TableState) {
  const column = state.sort && isSortKey(state.sort.column) ? state.sort.column : 'clientId';
  const sign = state.sort?.direction === 'desc' ? -1 : 1;
  const value = SORT_VALUES[column];
  const sorted = clients
    .filter((client) => matches(client, state))
    .toSorted((a, b) => sign * collator.compare(value(a), value(b)) || (a.clientId < b.clientId ? -1 : 1));
  const lastOffset = Math.max(0, Math.ceil(sorted.length / state.pageSize) - 1) * state.pageSize;
  const offset = Math.min((state.page - 1) * state.pageSize, lastOffset);
  return { items: sorted.slice(offset, offset + state.pageSize), total: sorted.length, offset };
}
