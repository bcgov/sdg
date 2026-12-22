import { Text } from '@repo/design-system/components/text';
import { useCallback, useState } from 'react';

import type { Admin } from '../../api/admins';
import { FormDialog } from '../feature-flags/form-dialog';
import type { Outcome } from './change-outcome';
import { ReasonForm } from './reason-form';
import { useChangeDialog } from './use-change-dialog';

interface RevokeDialogProps {
  /** The admin to revoke, or null while the dialog is closed. */
  admin: Admin | null;
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
}

/**
 * Revokes console admin with a reason (R7). core-api refuses revoking your own admin or the last one (R8); the
 * refusal shows in the dialog, which stays open.
 */
export function RevokeDialog({ admin, onClose, onDone }: Readonly<RevokeDialogProps>) {
  // Keeps the last admin's name while the dialog closes.
  const [shown, setShown] = useState(admin);
  if (admin !== null && admin !== shown) setShown(admin);
  const { run, isPending, notice, dismiss } = useChangeDialog('revoke', onDone);
  const close = useCallback(() => {
    dismiss();
    onClose();
  }, [dismiss, onClose]);
  const submit = useCallback(
    (reason: string) => {
      if (admin) run({ principalId: admin.principalId, name: admin.displayName }, reason);
    },
    [admin, run],
  );
  const name = shown?.displayName ?? '';
  return (
    <FormDialog
      title={`Revoke console admin from ${name}?`}
      isOpen={admin !== null}
      isPending={isPending}
      onClose={close}
    >
      <Text elementType="p">{name} will lose access to SDG Console on their next request.</Text>
      <ReasonForm
        submitLabel="Revoke console admin"
        danger
        isPending={isPending}
        notice={notice}
        onDismiss={dismiss}
        onSubmit={submit}
        onCancel={close}
      />
    </FormDialog>
  );
}
