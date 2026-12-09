// Entry of the loader IIFE (KTD5), one classic script per keyset, embedded with `integrity` (R1). The build injects
// the keyset and its public keys. `loadSharedUi` runs synchronously up to its first await, so it still sees this script
// as `document.currentScript`, and it never rejects.
import { SHARED_UI_MAJOR } from '../contract.ts';
import { loadSharedUi } from './loader.ts';

void loadSharedUi(
  { keyset: SDG_SHARED_UI_KEYSET, keys: SDG_SHARED_UI_KEYS, major: SHARED_UI_MAJOR },
  {
    document,
    fetch: (input, init) => fetch(input, init),
    storage: () => window.localStorage,
    now: () => Date.now(),
  },
);
