import { parseSearch, stringifySearch } from '@repo/design-system/router-search';
import type { QueryClient } from '@tanstack/react-query';
import { createRouter, type RouterHistory } from '@tanstack/react-router';

import type { ParentCrumb } from './components/app-shell/nav-items';
import { routeTree } from './routeTree.gen';

export interface RouterContext {
  queryClient: QueryClient;
}

export interface AppRouterOptions {
  queryClient: QueryClient;
  /** Defaults to browser history; tests pass a memory history. */
  history?: RouterHistory;
}

export function createAppRouter({ queryClient, history }: AppRouterOptions) {
  return createRouter({
    routeTree,
    context: { queryClient },
    // Every search value stays a plain string (KTD8); the default JSON-parses `?page=3` into a number.
    parseSearch,
    stringifySearch,
    defaultPreload: 'intent',
    // Let TanStack Query own freshness for data loaded through route loaders.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    ...(history ? { history } : {}),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
  interface HistoryState {
    /** What was just done to a service that is no longer there to say so, for its workspace's Services page. */
    servicesDone?: string;
  }
  interface StaticDataRouteOption {
    /** The page's title: its `h1`, and the last crumb of the top bar's breadcrumb. */
    title?: string;
    /** One line under the title on what the page is for. */
    description?: string;
    /** The page is about one thing, whose name it shows itself as the `h1` (`DetailHeading`). */
    isDetail?: boolean;
    /** The crumbs between Platform or the workspace and the page, outermost first. */
    parents?: readonly ParentCrumb[];
  }
}
