import { useQuery } from '@tanstack/react-query';

import { type Workspace, workspaceQueryOptions, type WorkspaceRole } from '../../api/workspaces';
import { useCurrentUser } from '../../auth/use-current-user';
import { useShellState } from '../app-shell/use-shell-state';

/** What the caller may do on a workspace's pages. */
export interface WorkspaceAccess {
  readonly workspace: Workspace;
  /** The caller's principal id, to find their own row. */
  readonly callerId: string;
  /** Their effective role: `admin` for a platform admin; null when they hold none, e.g. their removal is pending. */
  readonly role: WorkspaceRole | null;
  /** Holds an active membership of their own, so they can leave. */
  readonly member: boolean;
  /** Creates and edits the workspace's content: an editor or admin, unless the workspace is archived (read-only). */
  readonly canEdit: boolean;
  /** Adds, changes and removes members and edits Settings: an admin, unless the workspace is archived (read-only). */
  readonly canManage: boolean;
  /** Moves the workspace's services to another one: a platform admin, unless the workspace is archived (read-only). */
  readonly canMove: boolean;
}

/**
 * The workspace the layout already read, and the caller's role there from the shell's one query; null until
 * both have answered. A member whose removal is pending is no longer in that list, so they read only.
 */
export function useWorkspaceAccess(workspaceId: string): WorkspaceAccess | null {
  const { data: workspace } = useQuery(workspaceQueryOptions(workspaceId));
  const { data: user } = useCurrentUser();
  const shell = useShellState();
  if (!workspace || !user || shell.status !== 'ready' || !shell.current) return null;
  const { role, member } = shell.current;
  return {
    workspace,
    callerId: user.id,
    role,
    member,
    canEdit: (role === 'admin' || role === 'editor') && !workspace.readOnly,
    canManage: role === 'admin' && !workspace.readOnly,
    canMove: shell.mine.isPlatformAdmin && !workspace.readOnly,
  };
}
