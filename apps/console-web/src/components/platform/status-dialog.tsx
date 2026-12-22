import { AlertDialog } from '@repo/design-system/components/alert-dialog';
import { Button } from '@repo/design-system/components/button';
import { Modal } from '@repo/design-system/components/modal';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo, useState } from 'react';

import type { StatusChange } from './use-workspace-actions';

const COPY: Readonly<Record<StatusChange, { action: string; body: (name: string) => string }>> = {
  archive: {
    action: 'Archive',
    body: (name) =>
      `No member can open ${name} once it is archived, and it leaves their switcher. Their roles are kept, and you can restore it later.`,
  },
  restore: {
    action: 'Restore',
    body: (name) => `${name}'s members can open it again, with the roles they held when it was archived.`,
  },
};

interface StatusDialogProps {
  name: string;
  /** The change being confirmed; null when the dialog is closed. */
  change: StatusChange | null;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirms Archive or Restore (R15). Focus stays in the dialog and returns to the button that opened it. */
export function StatusDialog({ name, change, isPending, onConfirm, onCancel }: Readonly<StatusDialogProps>) {
  // Keeps the last change's text while the dialog closes.
  const [shown, setShown] = useState<StatusChange>(change ?? 'archive');
  if (change !== null && change !== shown) setShown(change);
  const { action, body } = COPY[shown];

  const onOpenChange = useCallback(
    (open: boolean) => {
      if (!open) onCancel();
    },
    [onCancel],
  );
  const buttons = useMemo(
    () => (
      <>
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
        <Button danger={shown === 'archive'} isPending={isPending} onPress={onConfirm}>
          {action}
        </Button>
      </>
    ),
    [action, isPending, onCancel, onConfirm, shown],
  );
  const title = `${action} ${name}?`;
  return (
    <Modal isOpen={change !== null} onOpenChange={onOpenChange} isKeyboardDismissDisabled={isPending}>
      <AlertDialog
        role="alertdialog"
        variant={shown === 'archive' ? 'destructive' : 'confirmation'}
        aria-label={title}
        title={title}
        isCloseable={false}
        buttons={buttons}
      >
        <Text elementType="p">{body(name)}</Text>
      </AlertDialog>
    </Modal>
  );
}
