import { keepPreviousData, type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';

import {
  type ActivityQuery,
  fetchActiveWorkspaces,
  fetchActivity,
  fetchDashboard,
  listWorkspaces,
  type WorkspaceListQuery,
} from '../../api/platform-workspaces';
import { myWorkspacesQueryKey, type Workspace, workspaceQueryKey } from '../../api/workspaces';
import { PENDING_REFETCH_MS } from '../workspace/use-members';

/**
 * The platform pages' queries. Lists and Activity sit under `['console', 'workspaces']` beside the workspace read
 * (`workspaceQueryKey`) and the members list (`memberKeys`, shared with the workspace's Members page), so one
 * invalidation refreshes them all. While a workspace's status isn't in OpenFGA yet, its list and detail refetch every
 * `PENDING_REFETCH_MS`, so the badge clears.
 */
export const platformKeys = {
  all: ['console', 'workspaces'] as const,
  list: (query: WorkspaceListQuery) => ['console', 'workspaces', 'list', query] as const,
  activity: (workspaceId: string, query: ActivityQuery) =>
    [...workspaceQueryKey(workspaceId), 'activity', query] as const,
  dashboard: ['console', 'dashboard'] as const,
};

export function useWorkspaceList(query: WorkspaceListQuery) {
  return useQuery({
    queryKey: platformKeys.list(query),
    queryFn: () => listWorkspaces(query),
    placeholderData: keepPreviousData,
    refetchInterval: (state) =>
      state.state.data?.items.some((workspace) => workspace.sync === 'pending') ? PENDING_REFETCH_MS : false,
  });
}

/** The workspaces a service can move to. */
export const activeWorkspacesQueryOptions = queryOptions({
  queryKey: [...platformKeys.all, 'active'] as const,
  queryFn: fetchActiveWorkspaces,
});

export function useDashboard() {
  return useQuery({ queryKey: platformKeys.dashboard, queryFn: fetchDashboard });
}

export function useActivity(workspaceId: string, query: ActivityQuery) {
  return useQuery({
    queryKey: platformKeys.activity(workspaceId, query),
    queryFn: () => fetchActivity(workspaceId, query),
    placeholderData: keepPreviousData,
  });
}

/**
 * After a create, edit, archive or restore: the workspace read takes core-api's answer, and the lists, Activity, the
 * dashboard and the shell's `console/me/workspaces` refetch, so the switcher shows the change at once.
 */
export function refreshAfterChange(queryClient: QueryClient, workspace?: Workspace): void {
  if (workspace) queryClient.setQueryData(workspaceQueryKey(workspace.id), workspace);
  void queryClient.invalidateQueries({ queryKey: platformKeys.all });
  void queryClient.invalidateQueries({ queryKey: platformKeys.dashboard });
  void queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey });
}
