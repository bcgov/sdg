import { queryOptions } from '@tanstack/react-query';

import { apiRequest } from './http';
import { type Coded, isCoded, textOf } from './localized';
import { expectShape, isObject } from './shapes';

export const CODE_LISTS_PATH = '/api/v1/console/code-lists';

/** An entry of a B.C. list. A retired one still labels content that has it, but can't be newly chosen. */
export interface ListEntry extends Coded {
  readonly retired: boolean;
}

export const CODE_LIST_NAMES = [
  'regions',
  'audiences',
  'accessTypes',
  'eligibilityTypes',
  'documentTypes',
  'resultTypes',
  'events',
  'organizationTypes',
] as const;
export type CodeListName = (typeof CODE_LIST_NAMES)[number];
export type CodeLists = Readonly<Record<CodeListName, readonly ListEntry[]>>;

const isListEntry = (value: unknown): value is ListEntry =>
  isObject(value) && isCoded(value) && typeof Reflect.get(value, 'retired') === 'boolean';

const isCodeLists = (value: unknown): value is CodeLists =>
  isObject(value) &&
  CODE_LIST_NAMES.every((name) => {
    const list = value[name];
    return Array.isArray(list) && list.every(isListEntry);
  });

export async function fetchCodeLists(): Promise<CodeLists> {
  return expectShape(await apiRequest(CODE_LISTS_PATH), isCodeLists);
}

/** The lists change only with a release of core-api, so an open tab reads them once an hour at most. */
export const codeListsQueryOptions = queryOptions({
  queryKey: ['console', 'code-lists'],
  queryFn: fetchCodeLists,
  staleTime: 60 * 60_000,
});

/** A Select's options: the entries that can be chosen, and any retired one the saved content (`saved`) already has. */
export function listOptions(list: readonly ListEntry[], saved: readonly string[] = []) {
  return list
    .filter((entry) => !entry.retired || saved.includes(entry.id))
    .map((entry) => ({ id: entry.id, label: textOf(entry.prefLabel) }));
}
