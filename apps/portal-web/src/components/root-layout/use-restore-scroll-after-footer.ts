import { useElementScrollRestoration } from '@tanstack/react-router';
import { useEffect } from 'react';

const FOOTER_TAG = 'sdg-footer';

/** What a person does to scroll or move the page themselves. */
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

const windowElement = (): Window => window;

/**
 * Re-applies the router's restored scroll position once `<sdg-footer>` is defined, on the page's first load.
 *
 * The router restores the position it saved (e.g. on a reload) on its first render. The edge-served footer is
 * defined later and reserves no height before then, so a position near the bottom is clamped to the shorter page,
 * and the page then grows under it. Nothing is done when the footer is already defined, when there is no saved
 * position, or once the person has scrolled, touched or used the keyboard themselves. Later navigations find the
 * footer already defined, so this only acts on the first load.
 */
export function useRestoreScrollAfterFooter(): void {
  const saved = useElementScrollRestoration({ getElement: windowElement });
  const target = saved?.scrollY;

  useEffect(() => {
    if (target === undefined || target <= 0 || customElements.get(FOOTER_TAG)) return undefined;

    let active = true;
    const stop = (): void => {
      active = false;
    };
    for (const type of USER_SCROLL_EVENTS) addEventListener(type, stop, { once: true, passive: true });

    const restore = (): void => {
      if (active && window.scrollY < target) window.scrollTo({ top: target, left: window.scrollX });
    };
    void (async () => {
      await customElements.whenDefined(FOOTER_TAG);
      // The element renders as it is defined; wait for that layout before scrolling.
      requestAnimationFrame(restore);
    })();

    return () => {
      stop();
      for (const type of USER_SCROLL_EVENTS) removeEventListener(type, stop);
    };
  }, [target]);
}
