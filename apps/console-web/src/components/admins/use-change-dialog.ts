import { useCallback, useState } from 'react';

import { changeFailure, changeOutcome, type ChangeAction, type Outcome } from './change-outcome';
import { useAdminChange } from './use-admins';

/** The person a grant or revoke is about. */
export interface Target {
  readonly principalId: string;
  readonly name: string;
}

/**
 * Runs a grant or revoke from its dialog: a confirmed answer closes the dialog and reports its outcome to the page;
 * a refusal stays in the dialog as a notice, with the reason kept, and its retry sends the same reason again.
 */
export function useChangeDialog(action: ChangeAction, onDone: (outcome: Outcome) => void) {
  const { mutate, isPending } = useAdminChange(action);
  const [notice, setNotice] = useState<ReturnType<typeof changeFailure>>(null);
  const run = useCallback(
    (target: Target, reason: string) => {
      const attempt = () => {
        setNotice(null);
        mutate(
          { principalId: target.principalId, reason },
          {
            onSuccess: (result) => onDone(changeOutcome(action, target.name, result)),
            onError: (error) => setNotice(changeFailure(error, target.name, attempt)),
          },
        );
      };
      attempt();
    },
    [action, mutate, onDone],
  );
  const dismiss = useCallback(() => setNotice(null), []);
  return { run, isPending, notice, dismiss };
}
