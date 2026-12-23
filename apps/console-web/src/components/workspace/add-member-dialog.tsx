import { Button } from '@repo/design-system/components/button';
import { Select } from '@repo/design-system/components/select';
import { Text } from '@repo/design-system/components/text';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { Key } from 'react-aria-components';

import { addMember, type MemberCandidate } from '../../api/members';
import { WORKSPACE_ROLE_LABELS, WORKSPACE_ROLES, type WorkspaceRole } from '../../api/workspaces';
import { FormDialog } from '../feature-flags/form-dialog';
import { NoticeAlert } from '../service-clients/notice';
import { changeFailure, changeStatus, type MemberStatus } from './member-feedback';
import { MemberSearch } from './member-search';
import { useRefreshAfterMemberChange } from './use-members';

import styles from './workspace.module.css';

const ROLE_ITEMS = WORKSPACE_ROLES.map((role) => ({ id: role, label: WORKSPACE_ROLE_LABELS[role] }));

interface AddMemberDialogProps {
  readonly workspaceId: string;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onDone: (status: MemberStatus) => void;
}

/** The person chosen, the role (viewer unless changed) and the add itself. */
function useAddMember(workspaceId: string, onDone: (status: MemberStatus) => void) {
  const refresh = useRefreshAfterMemberChange(workspaceId);
  const [person, setPerson] = useState<MemberCandidate | null>(null);
  const [role, setRole] = useState<WorkspaceRole>('viewer');
  const add = useMutation({
    mutationFn: (chosen: { person: MemberCandidate; role: WorkspaceRole }) =>
      addMember(workspaceId, chosen.person.principalId, chosen.role),
    onSuccess: async (change, chosen) => {
      await refresh();
      setPerson(null);
      setRole('viewer');
      onDone(changeStatus('added', chosen.person.displayName, change));
    },
  });
  const { mutate, reset } = add;
  const submit = useCallback(() => {
    if (person) mutate({ person, role });
  }, [mutate, person, role]);
  const clear = useCallback(() => {
    reset();
    setPerson(null);
    setRole('viewer');
  }, [reset]);
  const chooseRole = useCallback((key: Key | null) => {
    const next = WORKSPACE_ROLES.find((known) => known === key);
    if (next) setRole(next);
  }, []);
  const notice = add.isError && person ? changeFailure(add.error, person.displayName, submit) : null;
  return { person, setPerson, role, chooseRole, submit, clear, notice, isPending: add.isPending };
}

/**
 * Adds a member: search people who have signed in to the console, pick one, choose a role (viewer by default)
 * and add. A refusal (already a member, a change in progress) shows in the dialog, which stays open.
 */
export function AddMemberDialog({ workspaceId, isOpen, onClose, onDone }: AddMemberDialogProps) {
  const { person, setPerson, role, chooseRole, submit, clear, notice, isPending } = useAddMember(workspaceId, onDone);
  const close = useCallback(() => {
    clear();
    onClose();
  }, [clear, onClose]);
  return (
    <FormDialog title="Add a member" isOpen={isOpen} isPending={isPending} onClose={close}>
      {person ? (
        <>
          <Text elementType="p">
            Adding <strong>{person.displayName}</strong>
            {person.email ? ` (${person.email})` : ''}.
          </Text>
          <Select label="Role" items={ROLE_ITEMS} value={role} onChange={chooseRole} isDisabled={isPending} />
        </>
      ) : (
        <MemberSearch workspaceId={workspaceId} onChoose={setPerson} />
      )}
      {notice && <NoticeAlert notice={notice} />}
      <div className={styles.actions}>
        <Button variant="secondary" isDisabled={isPending} onPress={person ? clear : close}>
          {person ? 'Choose someone else' : 'Cancel'}
        </Button>
        {person && (
          <Button isPending={isPending} onPress={submit}>
            Add member
          </Button>
        )}
      </div>
    </FormDialog>
  );
}
