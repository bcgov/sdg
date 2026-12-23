import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { ApiError, type RefusedService } from '../../api/http';
import { archiveWorkspace } from '../../api/platform-workspaces';
import { restoreWorkspace, type Workspace } from '../../api/workspaces';
import type { Notice } from '../service-clients/notice';
import { changeFailure, pendingLabel } from './labels';
import { refreshAfterChange } from './queries';

/** Archive or Restore, once confirmed. */
export type StatusChange = 'archive' | 'restore';

/** The confirmation for a status change, saying when OpenFGA hasn't taken it yet. */
function doneText(change: StatusChange, workspace: Workspace): string {
  const done = `${change === 'archive' ? 'Archived' : 'Restored'} ${workspace.name}.`;
  const pending = pendingLabel(workspace, change);
  return pending
    ? `${done} ${pending}: members keep their current access until it is confirmed, usually within a few minutes.`
    : done;
}

interface Outcome {
  readonly done: (change: StatusChange, changed: Workspace) => void;
  readonly failed: (notice: Notice | null) => void;
  /** Published services stand in the way of archiving; null once a new attempt starts. */
  readonly blocked: (services: readonly RefusedService[] | null) => void;
}

/** The published services an archive was refused for (R25), or undefined for any other failure. */
const blockersOf = (error: unknown) =>
  error instanceof ApiError && error.reason === 'workspace-has-published-services' ? error.services : undefined;

/** Archive or Restore, sent; the outcome says what the page shows, and a retry from its notice sends it again. */
function useStatusChange(workspace: Workspace, { done, failed, blocked }: Outcome) {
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
            done(change, changed);
          },
          onError: (error) => {
            const services = blockersOf(error);
            if (services) blocked(services);
            else failed(changeFailure(error, workspace.name, attempt));
          },
        });
      failed(null);
      blocked(null);
      attempt();
    },
    [mutate, queryClient, workspace.name, done, failed, blocked],
  );
  return { run, isPending };
}

/**
 * A detail page's actions: Archive and Restore behind a confirmation, Edit details in a dialog, and the
 * confirmation or failure each leaves. Each change refreshes the lists, the dashboard and the switcher.
 * `lastChange` is the status change last made on this page, which the confirmation and the header's pending badge
 * both read, so a restore still awaiting OpenFGA says "Restore pending" in both.
 */
export function useWorkspaceActions(workspace: Workspace) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<StatusChange | null>(null);
  const [lastChange, setLastChange] = useState<StatusChange | null>(null);
  const [isEditing, setEditing] = useState(false);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [blockers, setBlockers] = useState<readonly RefusedService[] | null>(null);
  const done = useCallback((change: StatusChange, changed: Workspace) => {
    setConfirming(null);
    setLastChange(change);
    setStatus(doneText(change, changed));
  }, []);
  const failed = useCallback((next: Notice | null) => {
    if (next) setConfirming(null);
    setNotice(next);
  }, []);
  const { run, isPending } = useStatusChange(workspace, { done, failed, blocked: setBlockers });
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
    blockers,
    lastChange,
    isChanging: isPending,
    askArchive: useCallback(() => {
      setBlockers(null);
      setConfirming('archive');
    }, []),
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
