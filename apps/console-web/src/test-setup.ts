import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { setUpFontAwesome } from './font-awesome';
import { stubViewport } from './test-support/match-media';

// The same FontAwesome setup as main.tsx, so tests see the document head the edge CSP allows.
setUpFontAwesome();

// Testing Library only auto-registers cleanup when Vitest globals are enabled.
afterEach(cleanup);

// jsdom has no console-api: unless a test stubs fetch itself, every request answers 401 (signed out).
beforeEach(() => {
  // The router's scroll restoration calls scrollTo, which jsdom doesn't implement.
  vi.stubGlobal('scrollTo', vi.fn<typeof window.scrollTo>());
  // jsdom has no layout, so nothing to scroll into view. A test in the node environment has no elements at all.
  if (typeof Element !== 'undefined') {
    Element.prototype.scrollIntoView = vi.fn<typeof Element.prototype.scrollIntoView>();
  }
  // jsdom has no matchMedia: every test starts on a wide screen unless it stubs another width.
  stubViewport('wide');
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ statusCode: 401, message: 'Unauthorized' }, { status: 401 })),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// Devtools render only in dev; keep them out of jsdom.
vi.mock('./components/devtools', () => ({ Devtools: () => null }));
