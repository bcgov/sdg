/**
 * What a `:param` segment matches: letters, digits, `-` and `_`, such as an id. With no percent escape, dot or other
 * delimiter allowed, nothing between here and core-api can read the path as a different one.
 */
const PARAM_VALUE = /^[\w-]+$/;

function matchesPattern(path: string, pattern: string): boolean {
  const segments = path.split('/');
  const expected = pattern.split('/');
  return (
    segments.length === expected.length &&
    expected.every((part, i) => (part.startsWith(':') ? PARAM_VALUE.test(segments[i] ?? '') : part === segments[i]))
  );
}

/**
 * Whether a request is a GET to one of `patterns` (`BffModuleOptions.publicPaths`). It compares the path as received,
 * which is what gets forwarded, so an encoded or otherwise unusual spelling of a public path isn't public.
 */
export function isPublicRequest(
  req: { readonly method: string; readonly originalUrl: string },
  patterns: readonly string[] = [],
): boolean {
  if (req.method !== 'GET') return false;
  const [path = ''] = req.originalUrl.split('?', 1);
  return patterns.some((pattern) => matchesPattern(path, pattern));
}
