import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useId, useMemo, useState } from 'react';

import type { Member } from '../../api/members';
import type { WorkspacePerson } from '../../api/workspaces';
import { NoticeAlert } from '../service-clients/notice';
import { AddMemberDialog } from './add-member-dialog';
import { ConfirmDialog } from './confirm-dialog';
import { LeaveDialog } from './leave-dialog';
import type { MemberColumnsContext } from './member-columns';
import { LAST_ADMIN_EXPLANATION, type MemberStatus } from './member-feedback';
import { MembersTable } from './members-table';
import { type MemberActions, useMemberActions } from './use-members';
import { type WorkspaceAccess, useWorkspaceAccess } from './use-workspace-access';

import styles from './workspace.module.css';

/** The workspace's only active admin, whose role, removal and leaving core-api refuses (R21); null with several. */
const soleAdminOf = (admins: readonly WorkspacePerson[]) => (admins.length === 1 ? admins[0]! : null);

type Dialog = { kind: 'add' } | { kind: 'leave' } | { kind: 'remove'; member: Member } | null;

interface HeaderProps {
  readonly access: WorkspaceAccess;
  readonly soleAdmin: WorkspacePerson | null;
  readonly noteId: string;
  readonly onOpen: (dialog: Dialog) => void;
}

/** Why the last admin's controls are off (R21, AE3), and the page's actions: Leave for members, Add for admins. */
function MembersHeader({ access, soleAdmin, noteId, onOpen }: HeaderProps) {
  const { canManage, member, callerId } = access;
  const isSoleAdmin = soleAdmin?.principalId === callerId;
  const showNote = soleAdmin !== null && (canManage || isSoleAdmin);
  const who = isSoleAdmin ? "You're" : `${soleAdmin?.displayName ?? 'This person'} is`;
  const leave = useCallback(() => onOpen({ kind: 'leave' }), [onOpen]);
  const add = useCallback(() => onOpen({ kind: 'add' }), [onOpen]);
  return (
    <div className={styles.header}>
      <div>
        {showNote && (
          <Text elementType="p" id={noteId} size="small" color="secondary">
            {who} the only admin, so that role can't be changed or removed, and can't leave. {LAST_ADMIN_EXPLANATION}
          </Text>
        )}
      </div>
      <div className={styles.actions}>
        {member && (
          <Button
            variant="secondary"
            size="small"
            isDisabled={isSoleAdmin}
            aria-describedby={isSoleAdmin ? noteId : undefined}
            onPress={leave}
          >
            Leave workspace
          </Button>
        )}
        {canManage && (
          <Button size="small" onPress={add}>
            Add member
          </Button>
        )}
      </div>
    </div>
  );
}

interface DialogsProps {
  readonly access: WorkspaceAccess;
  readonly dialog: Dialog;
  readonly onClose: () => void;
  readonly actions: MemberActions;
}

/** The add, leave and remove dialogs; a confirmed removal shows in flight on its row. */
function MembersDialogs({ access, dialog, onClose, actions }: DialogsProps) {
  const { workspace } = access;
  const { remove, setStatus } = actions;
  const removing = dialog?.kind === 'remove' ? dialog.member : null;
  const confirmRemove = useCallback(() => {
    if (removing) remove(removing);
    onClose();
  }, [removing, remove, onClose]);
  const added = useCallback(
    (status: MemberStatus) => {
      setStatus(status);
      onClose();
    },
    [setStatus, onClose],
  );
  return (
    <>
      {access.canManage && (
        <AddMemberDialog workspaceId={workspace.id} isOpen={dialog?.kind === 'add'} onClose={onClose} onDone={added} />
      )}
      {access.member && (
        <LeaveDialog
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          isOpen={dialog?.kind === 'leave'}
          onClose={onClose}
        />
      )}
      <ConfirmDialog
        isOpen={removing !== null}
        title={`Remove ${removing?.displayName ?? ''}?`}
        confirmLabel="Remove"
        isPending={false}
        onConfirm={confirmRemove}
        onCancel={onClose}
      >
        <Text elementType="p">
          {removing?.displayName} will no longer be able to open {workspace.name}. The change is recorded in role
          history.
        </Text>
      </ConfirmDialog>
    </>
  );
}

/**
 * The Members page (R17–R21, R27, R32): everyone in the workspace with their role and any pending state. Admins add
 * members, change roles and remove; any member can leave. The last admin's controls are off, with the reason shown.
 */
function MembersView({ access }: Readonly<{ access: WorkspaceAccess }>) {
  const actions = useMemberActions(access.workspace.id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = useCallback(() => setDialog(null), []);
  const noteId = useId();
  const soleAdmin = soleAdminOf(access.workspace.admins);
  const { changeRole, chosen, busy, status, notice, dismiss } = actions;
  const onRemove = useCallback((member: Member) => setDialog({ kind: 'remove', member }), []);
  const context = useMemo<MemberColumnsContext>(
    () => ({
      canManage: access.canManage,
      soleAdminId: soleAdmin?.principalId ?? null,
      soleAdminNoteId: noteId,
      chosen,
      busy,
      onChangeRole: changeRole,
      onRemove,
    }),
    [access.canManage, soleAdmin?.principalId, noteId, chosen, busy, changeRole, onRemove],
  );
  return (
    <div className={styles.page}>
      <div className={styles.notices}>
        <output className={styles.status} aria-label="Member updates">
          {status && <InlineAlert variant={status.variant} description={status.text} />}
        </output>
        {notice && <NoticeAlert notice={notice} onDismiss={dismiss} />}
      </div>
      <MembersHeader access={access} soleAdmin={soleAdmin} noteId={noteId} onOpen={setDialog} />
      <MembersTable workspaceId={access.workspace.id} context={context} />
      <MembersDialogs access={access} dialog={dialog} onClose={close} actions={actions} />
    </div>
  );
}

export function MembersPage({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const access = useWorkspaceAccess(workspaceId);
  return access ? <MembersView access={access} /> : null;
}
