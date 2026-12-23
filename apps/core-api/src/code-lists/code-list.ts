import type { LocalizedText } from '@repo/database';
import { z } from 'zod';

import { localizedTextSchema } from '../common/localized-text.js';

/**
 * One entry of a B.C. list (R3, KTD4). The `id` is what the database stores, so an entry is never removed or given
 * another id. To stop it being chosen, retire it: `{ ...code('old', 'Old entry'), retired: true }`.
 */
export const codeEntrySchema = z.object({ id: z.string(), prefLabel: localizedTextSchema, retired: z.boolean() });
export interface CodeEntry {
  readonly id: string;
  readonly prefLabel: LocalizedText;
  readonly retired: boolean;
}
export type CodeList = readonly CodeEntry[];

/** A stored code as responses give it. */
export const codedSchema = codeEntrySchema.omit({ retired: true });
export type Coded = Pick<CodeEntry, 'id' | 'prefLabel'>;

export const code = (id: string, label: string): CodeEntry => ({ id, prefLabel: { en: label }, retired: false });

export const NOT_IN_LIST = 'Choose an entry from the list';

/** Any code of the list, retired ones included: for filters, and for edits that may resend a saved code. */
export const knownCode = (list: CodeList) =>
  z.enum(
    list.map(({ id }) => id),
    NOT_IN_LIST,
  );

/** A code of the list that can be chosen now. */
export const currentCode = (list: CodeList) => knownCode(list.filter(({ retired }) => !retired));

export const isRetired = (list: CodeList, id: string): boolean =>
  list.some((entry) => entry.id === id && entry.retired);

/** The stored code with its label. Entries are never removed, so a code the list lacks is a fault. */
export function toCoded(list: CodeList, id: string): Coded {
  const entry = list.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`The code ${id} is not in its list`);
  return { id: entry.id, prefLabel: entry.prefLabel };
}
