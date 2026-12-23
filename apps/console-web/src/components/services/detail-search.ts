import { tableParamKeys, type TableState } from '@repo/design-system/components/data-table';

import type { ServiceHistoryQuery } from '../../api/services';
import { HISTORY_CONFIG, HISTORY_PREFIX, stringParams, type StringSearch } from '../feature-flags/table-search';

export const SERVICE_TABS = ['guide', 'history'] as const;
export type ServiceTab = (typeof SERVICE_TABS)[number];

/** Which version the Guide tab shows, when a service has both. */
export type GuideVersion = 'draft' | 'published';

const TAB_KEY = 'tab';
const VERSION_KEY = 'version';
const SERVICE_KEYS = [TAB_KEY, VERSION_KEY, ...tableParamKeys(HISTORY_CONFIG, HISTORY_PREFIX)];

/** A service page's own params: its tab, the version shown and its history's `h.`. */
export const serviceParams = (search: Readonly<Record<string, unknown>>) => stringParams(search, SERVICE_KEYS);

export const serviceTab = (search: StringSearch): ServiceTab => (search[TAB_KEY] === 'history' ? 'history' : 'guide');
export const guideVersion = (search: StringSearch): GuideVersion =>
  search[VERSION_KEY] === 'published' ? 'published' : 'draft';

/** `search` with `key` set, or left out for the page's default. */
function withParam(search: StringSearch, key: string, value: string | null): Record<string, string> {
  const { [key]: _replaced, ...rest } = stringParams(search);
  return value === null ? rest : { ...rest, [key]: value };
}

export const withTab = (search: StringSearch, tab: ServiceTab) =>
  withParam(search, TAB_KEY, tab === 'guide' ? null : tab);
export const withVersion = (search: StringSearch, version: GuideVersion) =>
  withParam(search, VERSION_KEY, version === 'draft' ? null : version);

export function serviceHistoryQuery({ pageSize, cursor }: TableState): ServiceHistoryQuery {
  return {
    limit: pageSize,
    before: cursor && 'before' in cursor ? cursor.before : undefined,
    after: cursor && 'after' in cursor ? cursor.after : undefined,
  };
}
