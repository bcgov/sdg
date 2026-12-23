import { act } from '@testing-library/react';
import { vi } from 'vitest';

import { MOBILE_QUERY, WIDE_QUERY } from '../components/app-shell/sidebar-context';

/** The shell's three layouts: the mobile panel, the icon rail and the full sidebar. */
export type ScreenWidth = 'narrow' | 'medium' | 'wide';

type Listener = (event: { matches: boolean; media: string }) => void;

const matchesAt = (media: string, width: ScreenWidth) =>
  (media === MOBILE_QUERY && width === 'narrow') || (media === WIDE_QUERY && width === 'wide');

/**
 * Stubs `matchMedia` (jsdom has none) so the shell's two width queries match or not; other queries never match.
 * `set` fires the changes of a resize. test-setup stubs a wide screen before every test.
 */
export function stubViewport(initial: ScreenWidth): { set: (width: ScreenWidth) => void } {
  let width = initial;
  const listeners = new Map<Listener, string>();
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() {
      return matchesAt(media, width);
    },
    addEventListener: (_type: string, listener: Listener) => listeners.set(listener, media),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  }));
  return {
    set(next) {
      width = next;
      act(() => {
        for (const [listener, media] of listeners) listener({ matches: matchesAt(media, next), media });
      });
    },
  };
}
