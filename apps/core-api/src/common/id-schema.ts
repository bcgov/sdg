import { z } from 'zod';

/**
 * A uuid naming a principal or workspace in a request, lowercased. `z.uuid()` accepts either case and keeps it,
 * but services, lock keys and OpenFGA tuples compare ids as text, so an uppercased id would name another lock and
 * other tuples than the row Postgres returns (always lowercase).
 */
export const idSchema = z.uuid().transform((id) => id.toLowerCase());

/** `@Param(name, idParam)`: a principal or workspace id path parameter. */
export const idParam = { schema: idSchema };
