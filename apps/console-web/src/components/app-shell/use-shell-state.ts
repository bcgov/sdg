import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

import {
  myWorkspacesQueryKey,
  myWorkspacesQueryOptions,
  type MyWorkspace,
  type MyWorkspaces,
  workspaceQueryOptions,
  type WorkspaceRole,
} from '../../api/workspaces';
import { navFor, type NavMode, type ShellNav } from './nav-items';

/** The workspace a `/w/` page is in (R23). */
export interface CurrentWorkspace {
  readonly id: string;
  /** From the caller's list, or the workspace read when they aren't a member; null until either has answered. */
  readonly name: string | null;
  /** The caller's effective role there (R19: `admin` for a console admin); null when they have none. */
  readonly role: WorkspaceRole | null;
  /** The role as the switcher shows it, e.g. "Admin (platform)"; null when they have none. */
  readonly roleLabel: string | null;
  /** False when a console admin acts through R19 in a workspace they don't belong to. */
  readonly member: boolean;
  /** Archived and opened read-only by a platform admin (KTD13). */
  readonly readOnly: boolean;
}

/** The shell's view of `console/me/workspaces` (KTD20). A refetch keeps the previous answer until the new one lands. */
export type ShellState =
  | { readonly status: 'pending' }
  | { readonly status: 'error'; readonly retry: () => void }
  | {
      readonly status: 'ready';
      readonly mine: MyWorkspaces;
      readonly mode: NavMode;
      readonly nav: ShellNav;
      readonly current: CurrentWorkspace | null;
    };

const WORKSPACE_PATH = /^\/w\/([^/]+)/;

/** The workspace id a path is in: anything under `/w/` is workspace mode (KTD19). */
export function workspaceIdOf(pathname: string): string | null {
  const match = WORKSPACE_PATH.exec(pathname);
  return match ? decodeURIComponent(match[1]!) : null;
}

const ROLE_LABELS = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' } as const;

/** "Admin (platform)" when a console admin acts through R19, even where they also hold a lower role (R23). */
export function roleLabelOf(workspace: Pick<MyWorkspace, 'role' | 'viaPlatform'>): string {
  return workspace.viaPlatform ? 'Admin (platform)' : ROLE_LABELS[workspace.role];
}

function currentWorkspace(
  id: string,
  mine: MyWorkspaces,
  read: { name: string; readOnly: boolean } | undefined,
): CurrentWorkspace {
  const listed = mine.workspaces.find((workspace) => workspace.id === id);
  const effective = listed ?? (mine.isPlatformAdmin ? ({ role: 'admin', viaPlatform: true } as const) : null);
  return {
    id,
    name: listed?.name ?? read?.name ?? null,
    role: effective?.role ?? null,
    roleLabel: effective ? roleLabelOf(effective) : null,
    member: listed !== undefined,
    readOnly: read?.readOnly ?? false,
  };
}

function modeOf(mine: MyWorkspaces, current: CurrentWorkspace | null): NavMode {
  if (current) {
    const canManage = current.role === 'admin' && !current.readOnly;
    return { mode: 'workspace', workspaceId: current.id, canManage };
  }
  return mine.isPlatformAdmin ? { mode: 'platform' } : { mode: 'none' };
}

/** Mode, switcher contents, nav items and palette entries, all from one query and the current path (KTD20). */
export function useShellState(): ShellState {
  const pathname = useLocation({ select: (location) => location.pathname });
  const workspaceId = workspaceIdOf(pathname);
  const mine = useQuery(myWorkspacesQueryOptions);
  const read = useQuery({ ...workspaceQueryOptions(workspaceId ?? ''), enabled: workspaceId !== null });
  if (mine.data) {
    const current = workspaceId === null ? null : currentWorkspace(workspaceId, mine.data, read.data);
    const mode = modeOf(mine.data, current);
    return { status: 'ready', mine: mine.data, mode, nav: navFor(mode), current };
  }
  if (mine.isError) return { status: 'error', retry: () => void mine.refetch() };
  return { status: 'pending' };
}

/** Pages staff may open outside a workspace; every other one is Platform's (R11), so staff go to their landing. */
const STAFF_PAGES = new Set(['/', '/no-workspace', '/help', '/account-settings']);

/**
 * Mounted once, in the shell: refetches `console/me/workspaces` on every navigation, so a role change shows in the
 * navigation on the next page (R31, KTD20), and sends staff outside `/w/` to their landing.
 */
export function useShellQuerySync(): void {
  const pathname = useLocation({ select: (location) => location.pathname });
  const queryClient = useQueryClient();
  const router = useRouter();
  const { data } = useQuery(myWorkspacesQueryOptions);
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    void queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey });
  }, [pathname, queryClient]);
  const isStaff = data?.isPlatformAdmin === false;
  useEffect(() => {
    if (!isStaff || workspaceIdOf(pathname) !== null || STAFF_PAGES.has(pathname)) return;
    void router.navigate({ to: '/', replace: true });
  }, [isStaff, pathname, router]);
}
