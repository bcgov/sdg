import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { archiveWorkspace } from '../../api/platform-workspaces';
import { restoreWorkspace, type Workspace } from '../../api/workspaces';
import type { Notice } from '../service-clients/notice';
import { changeFailure, pendingLabel } from './labels';
import { refreshAfterChange } from './queries';

/** Archive or Restore, once confirmed (R15). */
export type StatusChange = 'archive' | 'restore';

/** The confirmation for a status change, saying when OpenFGA hasn't taken it yet (R4). */
function doneText(change: StatusChange, workspace: Workspace): string {
  const done = `${change === 'archive' ? 'Archived' : 'Restored'} ${workspace.name}.`;
  const pending = pendingLabel(workspace, change);
  return pending
    ? `${done} ${pending}: members keep their current access until it is confirmed, usually within a few minutes.`
    : done;
}

interface Outcome {
  readonly done: (text: string) => void;
  readonly failed: (notice: Notice | null) => void;
}

/** Archive or Restore, sent; the outcome says what the page shows, and a retry from its notice sends it again. */
function useStatusChange(workspace: Workspace, { done, failed }: Outcome) {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: (change: StatusChange) =>
      change === 'archive' ? archiveWorkspace(workspace.id) : restoreWorkspace(workspace.id),
  });
  const run = useCallback(
    (change: StatusChange) => {
      const attempt = () =>
        mutate(change, {
          onSuccess: (changed) => {
            refreshAfterChange(queryClient, changed);
            done(doneText(change, changed));
          },
          onError: (error) => failed(changeFailure(error, workspace.name, attempt)),
        });
      failed(null);
      attempt();
    },
    [mutate, queryClient, workspace.name, done, failed],
  );
  return { run, isPending };
}

/**
 * A detail page's actions (R15, KTD21): Archive and Restore behind a confirmation, Edit details in a dialog, and the
 * confirmation or failure each leaves. Each change refreshes the lists, the dashboard and the switcher.
 */
export function useWorkspaceActions(workspace: Workspace) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<StatusChange | null>(null);
  const [isEditing, setEditing] = useState(false);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const done = useCallback((text: string) => {
    setConfirming(null);
    setStatus(text);
  }, []);
  const failed = useCallback((next: Notice | null) => {
    if (next) setConfirming(null);
    setNotice(next);
  }, []);
  const { run, isPending } = useStatusChange(workspace, { done, failed });
  const confirm = useCallback(() => {
    if (confirming) run(confirming);
  }, [confirming, run]);
  const onEdited = useCallback(
    (edited: Workspace) => {
      refreshAfterChange(queryClient, edited);
      setEditing(false);
      setStatus(`Saved ${edited.name}.`);
    },
    [queryClient],
  );
  return {
    status,
    notice,
    dismiss: useCallback(() => setNotice(null), []),
    confirming,
    isChanging: isPending,
    askArchive: useCallback(() => setConfirming('archive'), []),
    askRestore: useCallback(() => setConfirming('restore'), []),
    cancel: useCallback(() => setConfirming(null), []),
    confirm,
    isEditing,
    edit: useCallback(() => setEditing(true), []),
    closeEdit: useCallback(() => setEditing(false), []),
    onEdited,
  };
}

export type WorkspaceActions = ReturnType<typeof useWorkspaceActions>;
