import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import { myWorkspacesQueryKey, restoreWorkspace, type Workspace, workspaceQueryKey } from '../../api/workspaces';

/** What a failed Restore says; a 401 or an ejecting 403 has already left the page (useRefusalRedirects). */
function failureText(error: unknown): string {
  return apiErrorKind(error) === 'unavailable'
    ? 'The service is temporarily unavailable. Nothing was changed; try again in a moment.'
    : "The workspace couldn't be restored. Reload the page and try again.";
}

/**
 * The banner over an archived workspace a platform admin opened read-only (R15, AE4, KTD13): Restore is the only
 * action. Restoring swaps in core-api's answer, which is no longer read-only, so the pages' controls come back.
 */
export function ArchivedBanner({ workspace }: Readonly<{ workspace: Workspace }>) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () => restoreWorkspace(workspace.id),
    onSuccess: (restored) => {
      queryClient.setQueryData(workspaceQueryKey(workspace.id), restored);
      void queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey });
    },
  });
  const { mutate, isPending } = restore;
  const onRestore = useCallback(() => mutate(), [mutate]);
  const buttons = useMemo(
    () => (
      <Button variant="secondary" size="small" isDisabled={isPending} onPress={onRestore}>
        Restore
      </Button>
    ),
    [isPending, onRestore],
  );
  return (
    <InlineAlert
      variant="warning"
      title="Archived, read only"
      description={
        restore.isError
          ? failureText(restore.error)
          : `${workspace.name} is archived: its members can't open it. Restore it to change its details or members.`
      }
      buttons={buttons}
    />
  );
}
