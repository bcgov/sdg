/** Pairs each item with its place in the list, its React key: a guide's rows have no ids, and never move. */
export function numbered<T>(items: readonly T[]): { position: number; item: T }[] {
  return items.map((item, position) => ({ position, item }));
}
