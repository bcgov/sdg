import { Text } from '@repo/design-system/components/text';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';

import { leaveWorkspace } from '../../api/members';
import { myWorkspacesQueryKey, myWorkspacesQueryOptions } from '../../api/workspaces';
import { type Landing, landingFor, readLastWorkspace } from '../../landing';
import { NoticeAlert } from '../service-clients/notice';
import { ConfirmDialog } from './confirm-dialog';
import { changeFailure } from './member-feedback';

interface LeaveDialogProps {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

/** Leaving lands on the caller's next workspace, Platform › Dashboard for an admin, or the "ask to be added" page. */
function useGoToLanding(workspaceId: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey });
    const mine = await queryClient.fetchQuery(myWorkspacesQueryOptions);
    const next: Landing = landingFor(mine, readLastWorkspace(), workspaceId);
    if (next.kind === 'workspace') {
      await router.navigate({ to: '/w/$workspaceId/overview', params: { workspaceId: next.workspaceId } });
    } else {
      await router.navigate({ to: next.kind === 'dashboard' ? '/dashboard' : '/no-workspace' });
    }
  }, [queryClient, router, workspaceId]);
}

/**
 * "Leave workspace" (R32), after a confirmation. core-api refuses the last admin (R21), which the dialog shows in
 * place; the page already disables Leave for them.
 */
export function LeaveDialog({ workspaceId, workspaceName, isOpen, onClose }: LeaveDialogProps) {
  const goToLanding = useGoToLanding(workspaceId);
  const leave = useMutation({ mutationFn: () => leaveWorkspace(workspaceId), onSuccess: goToLanding });
  const { mutate, reset } = leave;
  const confirm = useCallback(() => mutate(), [mutate]);
  const cancel = useCallback(() => {
    reset();
    onClose();
  }, [onClose, reset]);
  const notice = leave.isError ? changeFailure(leave.error, 'you', confirm) : null;
  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={`Leave ${workspaceName}?`}
      confirmLabel="Leave workspace"
      isPending={leave.isPending}
      onConfirm={confirm}
      onCancel={cancel}
    >
      <Text elementType="p">
        You will no longer be able to open {workspaceName}. A workspace admin can add you again.
      </Text>
      {notice && <NoticeAlert notice={notice} />}
    </ConfirmDialog>
  );
}
