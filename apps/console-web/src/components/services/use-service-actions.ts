import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';

import { textOf } from '../../api/localized';
import { type ConsoleService, serviceKeys, type VersionRef } from '../../api/services';
import { currentVersion } from './labels';
import {
  type CommandFailure,
  commandFailure,
  type CommandKind,
  doneText,
  refOf,
  sendCommand,
  type ServiceCommand,
} from './service-commands';
import { refreshServices } from './use-services';

/** The commands that ask first: a confirmation, or a dialog with a field. */
export type AskedKind = Extract<CommandKind, 'publish' | 'unpublish' | 'discard' | 'delete' | 'return' | 'move'>;

/**
 * The dialog that is open, with the version and name that were on the page when it opened. A draft that changes behind
 * the dialog is then refused, not published unread.
 */
export interface Asking {
  readonly kind: AskedKind;
  readonly name: string;
  readonly at: VersionRef | null;
}

/** After a command: the service may be gone from this workspace, have a new draft to write, or just have changed. */
function useAfterCommand({ id, workspaceId }: ConsoleService, confirm: (text: string) => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useCallback(
    async (command: ServiceCommand, changed: ConsoleService | null, name: string) => {
      const done = doneText(command, name);
      if (command.kind === 'delete' || command.kind === 'move') {
        await navigate({ to: '/w/$workspaceId/services', params: { workspaceId }, state: { servicesDone: done } });
        queryClient.removeQueries({ queryKey: serviceKeys.detail(workspaceId, id) });
        refreshServices(queryClient, workspaceId);
        if (command.kind === 'move') refreshServices(queryClient, command.to.id);
        return;
      }
      refreshServices(queryClient, workspaceId, changed ?? undefined);
      if (command.kind === 'start') {
        await navigate({ to: '/w/$workspaceId/services/$serviceId/edit', params: { workspaceId, serviceId: id } });
      } else confirm(done);
    },
    [confirm, id, navigate, queryClient, workspaceId],
  );
}

/** Sends one command at a time and keeps what the latest left on the page: its confirmation, or why it was refused. */
function useCommand(service: ConsoleService, onSettled: () => void) {
  const { id, workspaceId } = service;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState<CommandFailure | null>(null);
  const after = useAfterCommand(service, setStatus);
  const { mutate, isPending, variables } = useMutation({
    mutationFn: (command: ServiceCommand) => sendCommand(workspaceId, id, command),
  });
  const run = useCallback(
    (command: ServiceCommand, name: string, onDone?: () => void) => {
      const attempt = () => {
        setFailure(null);
        setStatus('');
        mutate(command, {
          onSuccess: (changed) => {
            onDone?.();
            void after(command, changed, name);
          },
          onError: (error) => {
            setFailure(commandFailure(error, name, attempt));
            // The refusal may mean this page is out of date.
            refreshServices(queryClient, workspaceId);
          },
          onSettled,
        });
      };
      attempt();
    },
    [after, mutate, onSettled, queryClient, workspaceId],
  );
  const dismiss = useCallback(() => setFailure(null), []);
  return { status, failure, dismiss, run, running: isPending ? variables.kind : null };
}

/** A service page's actions, the dialog open for one, and what the latest left on the page. */
export function useServiceActions(service: ConsoleService) {
  const [asking, setAsking] = useState<Asking | null>(null);
  // Kept past a refusal, so a reviewer never writes the comment twice.
  const [comment, setComment] = useState('');
  const close = useCallback(() => setAsking(null), []);
  const { run, ...latest } = useCommand(service, close);
  const current = currentVersion(service);
  const name = current ? textOf(current.content.name) : 'This service';
  const at = service.open && refOf(service.open);
  return {
    ...latest,
    name,
    asking,
    close,
    ask: (kind: AskedKind) => setAsking({ kind, name, at }),
    start: () => run({ kind: 'start' }, name),
    republish: () => run({ kind: 'republish' }, name),
    submit: () => at && run({ kind: 'submit', at }, name),
    withdraw: () => at && run({ kind: 'withdraw', at }, name),
    comment,
    setComment,
    /** Sends what the open dialog asked about. */
    confirm: (command: ServiceCommand) =>
      asking && run(command, asking.name, command.kind === 'return' ? () => setComment('') : undefined),
  };
}

export type ServiceActions = ReturnType<typeof useServiceActions>;
