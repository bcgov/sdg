const UNIQUE_VIOLATION = '23505';

/** Whether the error, or one in its cause chain, is a unique violation of the index. */
export function isUniqueViolation(error: unknown, index: string): boolean {
  for (let current = error; current instanceof Object; current = 'cause' in current ? current.cause : undefined) {
    if ('code' in current && current.code === UNIQUE_VIOLATION) {
      return !('constraint' in current) || current.constraint === index;
    }
  }
  return false;
}
