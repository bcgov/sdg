import { Button } from '@repo/design-system/components/button';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo, useState } from 'react';

import type { Person } from '../../api/feature-flags';
import { FormDialog } from '../feature-flags/form-dialog';
import { PeopleSearch } from '../feature-flags/people-search';
import type { Outcome } from './change-outcome';
import { ReasonForm } from './reason-form';
import { useChangeDialog } from './use-change-dialog';

import styles from '../feature-flags/feature-flags.module.css';

interface GrantDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
}

/**
 * Grants console admin (R7): find a person among those who signed in to the console (KTD13), then give a reason. A
 * refusal keeps the dialog open with the reason typed.
 */
export function GrantDialog({ isOpen, onClose, onDone }: Readonly<GrantDialogProps>) {
  const [chosen, setChosen] = useState<Person | null>(null);
  const close = useCallback(() => {
    setChosen(null);
    onClose();
  }, [onClose]);
  const done = useCallback(
    (outcome: Outcome) => {
      setChosen(null);
      onDone(outcome);
    },
    [onDone],
  );
  const { run, isPending, notice, dismiss } = useChangeDialog('grant', done);
  const chooseAgain = useCallback(() => {
    dismiss();
    setChosen(null);
  }, [dismiss]);
  const closeAll = useCallback(() => {
    dismiss();
    close();
  }, [dismiss, close]);
  const chooseAgainButton = useMemo(
    () => (
      <Button variant="tertiary" isDisabled={isPending} onPress={chooseAgain}>
        Choose someone else
      </Button>
    ),
    [isPending, chooseAgain],
  );
  const submit = useCallback(
    (reason: string) => {
      if (chosen) run({ principalId: chosen.principalId, name: chosen.displayName }, reason);
    },
    [chosen, run],
  );
  return (
    <FormDialog title="Grant console admin" isOpen={isOpen} isPending={isPending} onClose={closeAll}>
      {chosen ? (
        <>
          <Text elementType="p">
            Grant console admin to {chosen.displayName} ({chosen.email ?? 'no email'}).
          </Text>
          <ReasonForm
            submitLabel={`Grant console admin to ${chosen.displayName}`}
            isPending={isPending}
            notice={notice}
            onDismiss={dismiss}
            onSubmit={submit}
            onCancel={closeAll}
            extraActions={chooseAgainButton}
          />
        </>
      ) : (
        <>
          <PeopleSearch audience="console" onChoose={setChosen} />
          <div className={styles.actions}>
            <Button variant="secondary" onPress={closeAll}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </FormDialog>
  );
}
