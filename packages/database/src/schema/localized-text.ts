import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

/** Text residents read, by language code (`{ "en": "…" }`). English is required; other languages are optional. */
export interface LocalizedText {
  en: string;
  [language: string]: string;
}

/**
 * The CHECK that a language map holds English text whenever the column has a value. A missing `en` must be refused, and
 * a CHECK passes on null, hence the `coalesce`.
 */
export const hasEnglish = (column: AnyColumn): SQL => sql`${column} is null or coalesce(${column} ->> 'en', '') <> ''`;
