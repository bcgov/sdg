import { createFileRoute } from '@tanstack/react-router';

import { redirectMoved } from '../moved-pages';

/** The old URL of a page that moved (see `MOVED_PAGES`). */
export const Route = createFileRoute('/feature-flags')({ beforeLoad: redirectMoved('/feature-flags') });
