import { Button } from '@repo/design-system/components/button';
import { Dialog } from '@repo/design-system/components/dialog';
import { Form } from '@repo/design-system/components/form';
import { Heading } from '@repo/design-system/components/heading';
import { Modal } from '@repo/design-system/components/modal';
import { type ReactNode, type SyntheticEvent, useCallback, useId } from 'react';

import styles from '../platform/create-workspace.module.css';

interface ServiceDialogProps {
  title: string;
  description: string;
  submitLabel: string;
  isOpen: boolean;
  isPending: boolean;
  onSubmit: () => void;
  onClose: () => void;
  /** The fields; they unmount when the dialog closes. */
  children: ReactNode;
}

/** A dialog around a short form: its fields, then Cancel and the action at the end. */
export function ServiceDialog({
  title,
  description,
  submitLabel,
  isOpen,
  isPending,
  onSubmit,
  onClose,
  children,
}: Readonly<ServiceDialogProps>) {
  const titleId = useId();
  const onOpenChange = useCallback(
    (open: boolean) => {
      if (!open) onClose();
    },
    [onClose],
  );
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      onSubmit();
    },
    [onSubmit],
  );
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={!isPending} isKeyboardDismissDisabled={isPending}>
      <Dialog aria-labelledby={titleId}>
        <div className={styles.dialog}>
          <div className={styles.header}>
            <Heading level={2} id={titleId}>
              {title}
            </Heading>
            <p>{description}</p>
          </div>
          <Form className={styles.form} validationBehavior="aria" onSubmit={submit}>
            <div className={styles.body}>{children}</div>
            <div className={styles.footer}>
              <Button variant="secondary" isDisabled={isPending} onPress={onClose}>
                Cancel
              </Button>
              <Button type="submit" isPending={isPending}>
                {submitLabel}
              </Button>
            </div>
          </Form>
        </div>
      </Dialog>
    </Modal>
  );
}
