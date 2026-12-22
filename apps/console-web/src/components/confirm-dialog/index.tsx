import { AlertDialog } from '@repo/design-system/components/alert-dialog';
import { Button } from '@repo/design-system/components/button';
import { Modal } from '@repo/design-system/components/modal';
import { type ReactNode, useCallback, useMemo } from 'react';

interface ConfirmDialogProps {
  readonly isOpen: boolean;
  readonly title: string;
  readonly confirmLabel: string;
  readonly isPending: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /** A destructive dialog with a danger button (the default), or a plain confirmation. */
  readonly destructive?: boolean;
  /** What happens, and any refusal shown in place. */
  readonly children: ReactNode;
}

/**
 * Confirms a change. react-aria's modal traps focus, closes on Escape unless the change is in flight, and returns focus
 * to the button that opened it.
 */
export function ConfirmDialog({
  isOpen,
  title,
  confirmLabel,
  isPending,
  onConfirm,
  onCancel,
  destructive = true,
  children,
}: ConfirmDialogProps) {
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
        <Button danger={destructive} isPending={isPending} onPress={onConfirm}>
          {confirmLabel}
        </Button>
      </>
    ),
    [confirmLabel, destructive, isPending, onCancel, onConfirm],
  );
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} isKeyboardDismissDisabled={isPending}>
      <AlertDialog
        role="alertdialog"
        variant={destructive ? 'destructive' : 'confirmation'}
        aria-label={title}
        title={title}
        isCloseable={false}
        buttons={buttons}
      >
        {children}
      </AlertDialog>
    </Modal>
  );
}
