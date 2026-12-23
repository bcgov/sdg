import type { RowField } from './form-values';

// core-api's limits (service-content.schemas.ts). Checking them here says which field is too long, in plain words.
export const NAME_MAX = 150;
export const DESCRIPTION_MAX = 5000;
const TEXT_MAX = 500;
/** Rows in a section, and choices in a list. */
export const ROWS_MAX = 15;

const FIELD_MAX: Readonly<Partial<Record<RowField, number>>> = {
  name: NAME_MAX,
  customName: NAME_MAX,
  purpose: 90,
  hasTelephone: 50,
  hasEmail: 254,
};
export const fieldMax = (field: RowField): number => FIELD_MAX[field] ?? TEXT_MAX;
