import { redirect } from '@tanstack/react-router';

/** Pages that moved (old path prefix → new), whose old URLs were shipped and may be bookmarked. */
export const MOVED_PAGES = {
  '/admins': '/users',
  '/feature-flags': '/settings/feature-flags',
  '/role-history': '/settings/role-history',
  '/service-clients': '/settings/service-accounts',
} as const;

type MovedFrom = keyof typeof MOVED_PAGES;

interface OldLocation {
  readonly pathname: string;
  readonly searchStr: string;
  readonly hash: string;
}

/**
 * A `beforeLoad` for a moved page's old route: it sends the visitor to the new URL, replacing the old one in history,
 * with the rest of the path (a flag's key), the query string and the hash as they were. It runs before the sign-in
 * guard, which then sees the new URL.
 */
export function redirectMoved(from: MovedFrom) {
  return ({ location }: { location: OldLocation }): never => {
    const rest = location.pathname.slice(from.length);
    const hash = location.hash ? `#${location.hash}` : '';
    throw redirect({ href: `${MOVED_PAGES[from]}${rest}${location.searchStr}${hash}`, replace: true });
  };
}
