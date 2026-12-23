import { isObject, isString } from './shapes';

/** Text residents read, by language. English is always there, and the only language entered or shown in this release. */
export interface LocalizedText {
  readonly en: string;
}

export const isLocalizedText = (value: unknown): value is LocalizedText => isObject(value) && isString(value['en']);

export const isNullableLocalizedText = (value: unknown): value is LocalizedText | null =>
  value === null || isLocalizedText(value);

/** A value from one of the B.C. lists, as core-api answers it: its code and its label. */
export interface Coded {
  readonly id: string;
  readonly prefLabel: LocalizedText;
}

export const isCoded = (value: unknown): value is Coded =>
  isObject(value) && isString(value['id']) && isLocalizedText(value['prefLabel']);

/** The text the console shows. */
export const textOf = (text: LocalizedText): string => text.en;

/** What a form field holds, as a request sends it: null when it is blank. */
export function toLocalized(value: string): LocalizedText | null {
  const en = value.trim();
  return en === '' ? null : { en };
}
