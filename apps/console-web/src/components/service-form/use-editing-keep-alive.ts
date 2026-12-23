import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';

import { postKeepAlive } from '../../auth/keep-alive';

/** Under the 5-minute access token and well under the 30-minute idle limit, as portal-web's keep-alive. */
export const KEEP_ALIVE_INTERVAL_MS = 4 * 60_000;

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

/**
 * Keeps the session alive while someone works in the form, and only then (R35): at most once per interval, while the
 * tab is visible and they have clicked, typed, scrolled or touched since the last renewal. An idle or hidden tab never
 * renews, so an abandoned session still ends. Opening the page already called the API, so the first renewal waits.
 */
export function useEditingKeepAlive(): void {
  const { mutate: renew } = useMutation({ mutationKey: ['auth', 'keep-alive'], mutationFn: postKeepAlive });
  useEffect(() => {
    let lastRenewal = Date.now();
    let lastActivity = 0;
    const renewIfActive = () => {
      const isDue = Date.now() - lastRenewal >= KEEP_ALIVE_INTERVAL_MS;
      if (!isDue || lastActivity <= lastRenewal || document.visibilityState !== 'visible') return;
      lastRenewal = Date.now();
      renew();
    };
    const onActivity = () => {
      lastActivity = Date.now();
      renewIfActive();
    };
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true, capture: true });
    const timer = window.setInterval(renewIfActive, KEEP_ALIVE_INTERVAL_MS);
    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity, { capture: true });
      window.clearInterval(timer);
    };
  }, [renew]);
}
