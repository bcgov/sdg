import { Text } from '@repo/design-system/components/text';
import { useCallback } from 'react';

import { FormDialog } from '../feature-flags/form-dialog';
import type { ChangeAction, Outcome } from './change-outcome';
import { ReasonForm } from './reason-form';
import { type Target, useChangeDialog } from './use-change-dialog';

interface ChangeDialogProps {
  action: ChangeAction;
  /** The person whose console admin changes. */
  target: Target;
  isOpen: boolean;
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
}

const COPY: Readonly<Record<ChangeAction, (name: string) => { title: string; body: string; submit: string }>> = {
  grant: (name) => ({
    title: `Grant console admin to ${name}?`,
    body: `${name} will be able to use SDG Console, including granting and revoking console admin.`,
    submit: 'Grant console admin',
  }),
  revoke: (name) => ({
    title: `Revoke console admin from ${name}?`,
    body: `${name} will lose access to SDG Console on their next request.`,
    submit: 'Revoke console admin',
  }),
};

/**
 * Grants or revokes console admin with a reason (R7). core-api refuses revoking your own admin or the last one (R8)
 * and granting someone who never signed in to the console; a refusal shows in the dialog, which stays open.
 */
export function ChangeDialog({ action, target, isOpen, onClose, onDone }: Readonly<ChangeDialogProps>) {
  const { run, isPending, notice, dismiss } = useChangeDialog(action, onDone);
  const close = useCallback(() => {
    dismiss();
    onClose();
  }, [dismiss, onClose]);
  const submit = useCallback((reason: string) => run(target, reason), [run, target]);
  const copy = COPY[action](target.name);
  return (
    <FormDialog title={copy.title} isOpen={isOpen} isPending={isPending} onClose={close}>
      <Text elementType="p">{copy.body}</Text>
      <ReasonForm
        submitLabel={copy.submit}
        danger={action === 'revoke'}
        isPending={isPending}
        notice={notice}
        onDismiss={dismiss}
        onSubmit={submit}
        onCancel={close}
      />
    </FormDialog>
  );
}
