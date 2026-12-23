import { ApiError } from './http';

// Shape checks for console-api's answers: a body that doesn't match is treated as unexpected, never trusted.

export type Fields = Record<string, unknown>;

export const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
export const isString = (value: unknown): value is string => typeof value === 'string';
export const isNullableString = (value: unknown): value is string | null => value === null || isString(value);
export const isCount = (value: unknown): value is number => Number.isInteger(value);
export const isCursor = (value: unknown): value is number | null => value === null || isCount(value);
export const oneOf = (values: readonly unknown[], value: unknown) => values.includes(value);

/** A numbered page (`{ items, total, limit, offset }`) whose items all pass `isItem`. */
export function isNumberedPage(value: unknown, isItem: (item: unknown) => boolean): boolean {
  if (!isObject(value) || !Array.isArray(value['items'])) return false;
  const { items, total, limit, offset } = value;
  return items.every(isItem) && isCount(total) && isCount(limit) && isCount(offset);
}

/** A cursor page (`{ items, older, newer }`) whose items all pass `isItem`. */
export function isCursorPage(value: unknown, isItem: (item: unknown) => boolean): boolean {
  if (!isObject(value) || !Array.isArray(value['items'])) return false;
  return value['items'].every(isItem) && isCursor(value['older']) && isCursor(value['newer']);
}

/** A search page (`{ results, more }`) whose results all pass `isItem`. */
export function isSearchPage(value: unknown, isItem: (item: unknown) => boolean): boolean {
  if (!isObject(value) || !Array.isArray(value['results'])) return false;
  return value['results'].every(isItem) && typeof value['more'] === 'boolean';
}

/** The body, if it has the expected shape; otherwise the answer is treated as unexpected. */
export function expectShape<T>(body: unknown, guard: (value: unknown) => value is T): T {
  if (!guard(body)) throw new ApiError('unexpected', undefined, ['console-api returned an unexpected body']);
  return body;
}

/** The most a numbered list answers at once. */
export const MAX_PAGE = 100;

/** Every item of a numbered list, over as many pages of `MAX_PAGE` as that takes. */
export async function fetchAllPages<T>(
  page: (offset: number) => Promise<{ readonly items: readonly T[]; readonly total: number }>,
): Promise<readonly T[]> {
  const first = await page(0);
  const more = Math.max(0, Math.ceil(first.total / MAX_PAGE) - 1);
  const rest = await Promise.all(Array.from({ length: more }, (_, index) => page((index + 1) * MAX_PAGE)));
  return [first, ...rest].flatMap(({ items }) => items);
}

/** The query string of the fields that are set, in the order given. */
export function queryString(fields: Readonly<Record<string, string | number | undefined>>): string {
  const entries = Object.entries(fields).flatMap(([name, value]) =>
    value === undefined ? [] : [[name, String(value)]],
  );
  return new URLSearchParams(entries).toString();
}
