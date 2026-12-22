import { Text } from '@repo/design-system/components/text';
import { useState } from 'react';

import { ConfirmDialog } from '../confirm-dialog';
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

/** Confirms Archive or Restore, keeping the last change's text while the dialog closes. */
export function StatusDialog({ name, change, isPending, onConfirm, onCancel }: Readonly<StatusDialogProps>) {
  const [shown, setShown] = useState<StatusChange>(change ?? 'archive');
  if (change !== null && change !== shown) setShown(change);
  const { action, body } = COPY[shown];
  return (
    <ConfirmDialog
      isOpen={change !== null}
      title={`${action} ${name}?`}
      confirmLabel={action}
      isPending={isPending}
      onConfirm={onConfirm}
      onCancel={onCancel}
      destructive={shown === 'archive'}
    >
      <Text elementType="p">{body(name)}</Text>
    </ConfirmDialog>
  );
}
