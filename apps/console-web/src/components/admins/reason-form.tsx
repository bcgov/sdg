import { Button } from '@repo/design-system/components/button';
import { Form } from '@repo/design-system/components/form';
import { TextArea } from '@repo/design-system/components/text-area';
import { type ReactNode, type SyntheticEvent, useCallback, useState } from 'react';

import { type Notice, NoticeAlert } from '../service-clients/notice';

import styles from '../feature-flags/feature-flags.module.css';

/** core-api's limit on a grant's or revoke's reason (R7). */
export const REASON_MAX = 500;

interface ReasonFormProps {
  /** The submit button's text, e.g. "Grant console admin". */
  submitLabel: string;
  danger?: boolean;
  isPending: boolean;
  /** Why the last attempt failed, shown above the buttons; the reason typed stays. */
  notice: Notice | null;
  onDismiss: () => void;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
  /** Extra actions beside Cancel, e.g. "Choose someone else". */
  extraActions?: ReactNode;
}

/**
 * The reason every grant and revoke needs (R7): required, not blank, at most 500 characters. Submit is disabled while
 * a change is in flight.
 */
export function ReasonForm(props: Readonly<ReasonFormProps>) {
  const { submitLabel, danger = false, isPending, notice, onDismiss, onSubmit, onCancel, extraActions } = props;
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const change = useCallback((value: string) => {
    setReason(value);
    setError(undefined);
  }, []);
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = reason.trim();
      if (trimmed === '') setError('Enter a reason for the access review.');
      else onSubmit(trimmed);
    },
    [reason, onSubmit],
  );
  return (
    <Form className={styles.form} validationBehavior="aria" onSubmit={submit}>
      <TextArea
        label="Reason"
        description="Recorded in the role history for the access review"
        value={reason}
        maxLength={REASON_MAX}
        onChange={change}
        isRequired
        isInvalid={error !== undefined}
        errorMessage={error}
      />
      {notice && <NoticeAlert notice={notice} onDismiss={onDismiss} />}
      <div className={styles.actions}>
        <Button type="submit" danger={danger} isPending={isPending}>
          {submitLabel}
        </Button>
        {extraActions}
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}
