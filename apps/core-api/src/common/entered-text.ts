import { z } from 'zod';

/**
 * Text someone typed, for every request field and search that reaches the database. Postgres can't hold a NUL
 * character in text, so one is refused here instead of failing the query.
 */
export const enteredText = (error?: string) =>
  z.string(error).refine((value) => !value.includes('\0'), 'Remove the NUL character');
