import { tableParamKeys, type TableConfig } from '@repo/design-system/components/data-table';

import { stringParams, type StringSearch } from '../feature-flags/table-search';

/** A workspace detail's tabs (R26); the URL's `tab` names any but the first. */
export const DETAIL_TABS = ['overview', 'members', 'activity'] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];
const TAB_KEY = 'tab';

/** The members, read only: search by name or email, sort by name (first), email or role. Params carry `m.`. */
export const MEMBERS_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  sortable: { displayName: 'asc', email: 'asc', role: 'asc' },
  defaultSort: { column: 'displayName', direction: 'asc' },
};
export const MEMBERS_PREFIX = 'm';

/** Activity pages through core-api's opaque cursors (R28). Params carry `a.`. */
export const ACTIVITY_CONFIG: TableConfig = { mode: 'cursor', isCursor: (raw) => /^[\w-]{1,200}$/.test(raw) };
export const ACTIVITY_PREFIX = 'a';

const DETAIL_KEYS = [
  TAB_KEY,
  ...tableParamKeys(MEMBERS_CONFIG, MEMBERS_PREFIX),
  ...tableParamKeys(ACTIVITY_CONFIG, ACTIVITY_PREFIX),
];

/** A detail page's own params: its tab, its members' `m.` and its Activity's `a.`. */
export const detailParams = (search: Readonly<Record<string, unknown>>) => stringParams(search, DETAIL_KEYS);

export function detailTab(search: StringSearch): DetailTab {
  return DETAIL_TABS.find((tab) => tab !== 'overview' && tab === search[TAB_KEY]) ?? 'overview';
}

/** `search` showing `tab`: the overview leaves the param out. */
export function withTab(search: StringSearch, tab: DetailTab): Record<string, string> {
  const { [TAB_KEY]: _replaced, ...rest } = stringParams(search);
  return tab === 'overview' ? rest : { ...rest, [TAB_KEY]: tab };
}
