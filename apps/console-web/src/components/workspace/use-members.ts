import { tableParamKeys, type TableConfig, type TableState } from '@repo/design-system/components/data-table';
import { keepPreviousData, type Query, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import {
  changeMemberRole,
  listMembers,
  type Member,
  type MemberChange,
  memberKeys,
  type MemberListQuery,
  type MemberPage,
  removeMember,
} from '../../api/members';
import { myWorkspacesQueryKey, workspaceQueryKey, type WorkspaceRole } from '../../api/workspaces';
import type { Notice } from '../service-clients/notice';
import { changeFailure, changeStatus, type MemberStatus } from './member-feedback';

/** The members list: search by name or email, sort by name (first), email or role. */
export const MEMBERS_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  sortable: { name: 'asc', email: 'asc', role: 'asc' },
  defaultSort: { column: 'name', direction: 'asc' },
};

export const MEMBERS_SEARCH_KEYS = tableParamKeys(MEMBERS_CONFIG);

/**
 * While anything shown is pending in OpenFGA (a member row, or a workspace's status on the platform pages), how often
 * it refetches, so its badge clears when the sync job lands it.
 */
export const PENDING_REFETCH_MS = 30_000;

export function memberListQuery(state: TableState): MemberListQuery {
  return {
    limit: state.pageSize,
    offset: (state.page - 1) * state.pageSize,
    q: state.search || undefined,
    sort: state.sort?.column,
    order: state.sort?.direction,
  };
}

const hasPending = (query: Query<MemberPage, Error, MemberPage>) =>
  query.state.data?.items.some((member) => member.pending !== null) ?? false;

/** One page of members; the previous page stays while the next loads. Pending rows refetch every 30 s and on focus. */
export function useMemberList(workspaceId: string, query: MemberListQuery) {
  return useQuery({
    queryKey: memberKeys.list(workspaceId, query),
    queryFn: () => listMembers(workspaceId, query),
    placeholderData: keepPreviousData,
    refetchInterval: (current) => (hasPending(current) ? PENDING_REFETCH_MS : false),
    refetchOnWindowFocus: hasPending,
  });
}

/**
 * After any member change: the workspace read (its admins and member count, and every members list under its key) and
 * the shell's own list, so a self-demotion takes Settings away.
 */
export function useRefreshAfterMemberChange(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceQueryKey(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey }),
      ]),
    [queryClient, workspaceId],
  );
}

type Change = { action: 'role'; member: Member; role: WorkspaceRole } | { action: 'remove'; member: Member };

const send = (workspaceId: string, change: Change): Promise<MemberChange> =>
  change.action === 'role'
    ? changeMemberRole(workspaceId, change.member.principalId, change.role)
    : removeMember(workspaceId, change.member.principalId);

/**
 * Role changes and removals from the list. A role commits at once and shows as chosen until core-api answers;
 * a refusal reverts it. The page shows the latest result: done, pending or why it was refused.
 */
export function useMemberActions(workspaceId: string) {
  const refresh = useRefreshAfterMemberChange(workspaceId);
  const [status, setStatus] = useState<MemberStatus | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [chosen, setChosen] = useState<Readonly<Record<string, WorkspaceRole>>>({});
  const forget = useCallback(
    (principalId: string) =>
      setChosen(({ [principalId]: _forgotten, ...rest }) => {
        return rest;
      }),
    [],
  );
  const mutation = useMutation({
    mutationFn: (change: Change) => send(workspaceId, change),
    onMutate: (change) => {
      setStatus(null);
      setNotice(null);
      if (change.action === 'role') setChosen((current) => ({ ...current, [change.member.principalId]: change.role }));
    },
    onSuccess: async (answer, change) => {
      setStatus(changeStatus(change.action === 'role' ? 'role' : 'removed', change.member.displayName, answer));
      await refresh();
      forget(change.member.principalId);
    },
    onError: (error, change) => {
      forget(change.member.principalId);
      setNotice(changeFailure(error, change.member.displayName, () => mutation.mutate(change)));
      void refresh();
    },
  });
  const { mutate } = mutation;
  const changeRole = useCallback(
    (member: Member, role: WorkspaceRole) => mutate({ action: 'role', member, role }),
    [mutate],
  );
  const remove = useCallback((member: Member) => mutate({ action: 'remove', member }), [mutate]);
  const dismiss = useCallback(() => setNotice(null), []);
  const busy = mutation.isPending ? mutation.variables.member.principalId : null;
  return { changeRole, remove, chosen, busy, status, setStatus, notice, dismiss };
}

export type MemberActions = ReturnType<typeof useMemberActions>;
