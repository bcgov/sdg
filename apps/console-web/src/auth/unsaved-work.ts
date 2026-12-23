import { useSyncExternalStore } from 'react';

/**
 * Whether the page holds changes that a redirect would lose. A session that ends meanwhile doesn't send the person to
 * sign in: the page keeps their text and offers sign-in in another tab (KTD14).
 */
let unsaved = false;
const listeners = new Set<() => void>();

export const hasUnsavedWork = () => unsaved;

export function setUnsavedWork(next: boolean): void {
  if (unsaved === next) return;
  unsaved = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useHasUnsavedWork = () => useSyncExternalStore(subscribe, hasUnsavedWork);
