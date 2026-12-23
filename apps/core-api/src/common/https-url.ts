import { enteredText } from './entered-text.js';
import { TEXT_MAX } from './localized-text.js';

/** `https:example.ca` parses as a web address too, but isn't what the message asks for. */
const isHttps = (value: string): boolean => /^https:\/\//i.test(value) && URL.canParse(value);

/** A web address staff enter, trimmed: https only, since residents follow it (R32). */
export const httpsUrl = enteredText()
  .trim()
  .max(TEXT_MAX)
  .refine(isHttps, 'Enter a web address that starts with https://');
