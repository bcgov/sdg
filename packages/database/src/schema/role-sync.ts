/** Whether a role row is held (`active`) or taken away and waiting for OpenFGA to confirm the removal (`revoked`). */
export const ROLE_STATES: readonly ['active', 'revoked'] = ['active', 'revoked'];
export type RoleState = (typeof ROLE_STATES)[number];

/** Whether OpenFGA matches the row (`synced`) or still has to be told (`pending`). */
export const SYNC_STATES: readonly ['synced', 'pending'] = ['synced', 'pending'];
export type SyncState = (typeof SYNC_STATES)[number];

/** `'a', 'b'`: a value list for a text CHECK. */
export const quotedList = (values: readonly string[]): string => values.map((value) => `'${value}'`).join(', ');
