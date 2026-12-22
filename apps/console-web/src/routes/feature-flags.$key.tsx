import { createFileRoute } from '@tanstack/react-router';

import { redirectMoved } from '../moved-pages';

/** A flag's old URL (see `MOVED_PAGES`); its parent route redirects first, so this one only gives the path a match. */
export const Route = createFileRoute('/feature-flags/$key')({ beforeLoad: redirectMoved('/feature-flags') });
