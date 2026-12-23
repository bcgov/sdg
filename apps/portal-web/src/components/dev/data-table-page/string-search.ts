/** A route's search params: every value a plain string, which is what the DataTable reads and writes. */
export type StringSearch = Readonly<Record<string, string | undefined>>;

/** The plain-string values in `search`. */
export function stringParams(search: Readonly<Record<string, unknown>>): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(search)) {
    if (typeof value === 'string') params[key] = value;
  }
  return params;
}
