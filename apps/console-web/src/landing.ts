import type { MyWorkspaces } from './api/workspaces';

/** Where the last workspace opened in this browser is kept (KTD19): per browser, not on the server. */
export const LAST_WORKSPACE_KEY = 'console.lastWorkspace';

/** Where `/` sends a signed-in person (KTD19, R12, R29). */
export type Landing =
  | { readonly kind: 'workspace'; readonly workspaceId: string }
  | { readonly kind: 'dashboard' }
  | { readonly kind: 'no-workspace' };

/** The last workspace opened here, or null; a blocked store (private mode, policy) counts as nothing stored. */
export function readLastWorkspace(): string | null {
  try {
    return localStorage.getItem(LAST_WORKSPACE_KEY);
  } catch (error) {
    console.warn('console-web: could not read the last workspace', error);
    return null;
  }
}

export function storeLastWorkspace(workspaceId: string): void {
  try {
    localStorage.setItem(LAST_WORKSPACE_KEY, workspaceId);
  } catch (error) {
    console.warn('console-web: could not store the last workspace', error);
  }
}

/**
 * The landing (KTD19): the last-used workspace while it is still one of the caller's active workspaces, else
 * Platform › Dashboard for a platform admin, else their first workspace, else the "ask a workspace admin" page.
 * An archived workspace has left the list, so it falls through. `excluding` skips a workspace the caller was just
 * refused on (R31), so its "next workspace" link never points back at it.
 */
export function landingFor(mine: MyWorkspaces, lastUsed: string | null, excluding?: string): Landing {
  const open = mine.workspaces.filter((workspace) => workspace.id !== excluding);
  if (lastUsed !== null && open.some((workspace) => workspace.id === lastUsed)) {
    return { kind: 'workspace', workspaceId: lastUsed };
  }
  if (mine.isPlatformAdmin) return { kind: 'dashboard' };
  const first = open[0];
  return first ? { kind: 'workspace', workspaceId: first.id } : { kind: 'no-workspace' };
}
