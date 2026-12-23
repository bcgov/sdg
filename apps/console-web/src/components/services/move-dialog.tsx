import { Select } from '@repo/design-system/components/select';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import type { Key } from 'react-aria-components';

import type { Workspace } from '../../api/workspaces';
import { activeWorkspacesQueryOptions } from '../platform/queries';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { ServiceDialog } from './service-dialog';
import type { ServiceActions } from './use-service-actions';

const NO_WORKSPACES: readonly Workspace[] = [];

/** The active workspaces a service can move to: every one but its own. */
function useDestinations(workspaceId: string, enabled: boolean) {
  const { data = NO_WORKSPACES, error, isPending, refetch } = useQuery({ ...activeWorkspacesQueryOptions, enabled });
  const items = useMemo(
    () => data.filter(({ id }) => id !== workspaceId).map(({ id, name }) => ({ id, label: name })),
    [data, workspaceId],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  return { items, isPending, notice: error && loadFailureNotice(error, 'The workspaces', retry) };
}

interface MoveDialogProps {
  /** The workspace the service is in now, which isn't offered. */
  workspaceId: string;
  actions: ServiceActions;
}

/** Moves the service, with its draft and history, to another active workspace. */
export function MoveDialog({ workspaceId, actions }: Readonly<MoveDialogProps>) {
  const { asking, confirm, close, running, name } = actions;
  const moving = asking?.kind === 'move' ? asking : null;
  const [chosen, setChosen] = useState<Key | null>(null);
  const [error, setError] = useState<string | undefined>();
  const { items, isPending, notice } = useDestinations(workspaceId, moving !== null);
  const submit = useCallback(() => {
    const to = items.find(({ id }) => id === chosen);
    if (to) confirm({ kind: 'move', to: { id: to.id, name: to.label } });
    else setError('Choose a workspace.');
  }, [chosen, confirm, items]);
  const choose = useCallback((key: Key | null) => {
    setChosen(key);
    setError(undefined);
  }, []);
  const cancel = useCallback(() => {
    choose(null);
    close();
  }, [choose, close]);
  return (
    <ServiceDialog
      title={`Move ${moving?.name ?? name}`}
      description="Its draft and history move with it, and residents can keep reading it if it is published."
      submitLabel="Move"
      isOpen={moving !== null}
      isPending={running !== null}
      onSubmit={submit}
      onClose={cancel}
    >
      {notice && <NoticeAlert notice={notice} />}
      {isPending && <Text elementType="p">Loading the workspaces…</Text>}
      {!notice && !isPending && (
        <Select
          label="Workspace"
          placeholder="Choose a workspace"
          items={items}
          value={chosen}
          onChange={choose}
          isInvalid={error !== undefined}
          errorMessage={error}
        />
      )}
    </ServiceDialog>
  );
}
