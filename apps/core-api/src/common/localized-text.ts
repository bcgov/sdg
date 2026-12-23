import { z } from 'zod';

import { enteredText } from './entered-text.js';

/** Limits for text and web addresses that staff enter (KTD8). */
export const NAME_MAX = 150;
export const DESCRIPTION_MAX = 5000;
export const TEXT_MAX = 500;

/**
 * Text residents read, as a request sends it: a language map holding only `en`, trimmed (R12). Other languages are
 * refused until staff can enter them, so none is saved that nobody can see or correct.
 */
export const localizedText = (max: number) =>
  z.strictObject(
    { en: enteredText('Enter the text in English').trim().min(1, 'Enter the text in English').max(max) },
    { error: ({ code }) => (code === 'unrecognized_keys' ? 'Only English text can be saved for now' : undefined) },
  );

/** Text residents read, as a response gives it: a language map that always holds `en`. */
export const localizedTextSchema = z.object({ en: z.string() }).catchall(z.string());
