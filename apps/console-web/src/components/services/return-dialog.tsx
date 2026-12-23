import { TextArea } from '@repo/design-system/components/text-area';
import { useCallback, useState } from 'react';

import { ServiceDialog } from './service-dialog';
import type { ServiceActions } from './use-service-actions';

/** core-api's limit on a reviewer's comment. */
const COMMENT_MAX = 1000;

/** Returns a submitted service to its writers with a comment, which it needs. */
export function ReturnDialog({ actions }: Readonly<{ actions: ServiceActions }>) {
  const { asking, comment, setComment, confirm, close, running, name } = actions;
  const [error, setError] = useState<string | undefined>();
  const returning = asking?.kind === 'return' ? asking : null;
  const submit = useCallback(() => {
    const typed = comment.trim();
    if (typed === '') setError('Enter a comment that says what to change.');
    else if (returning?.at) confirm({ kind: 'return', at: returning.at, comment: typed });
  }, [comment, confirm, returning]);
  const change = useCallback(
    (value: string) => {
      setComment(value);
      setError(undefined);
    },
    [setComment],
  );
  const cancel = useCallback(() => {
    setError(undefined);
    close();
  }, [close]);
  return (
    <ServiceDialog
      title={`Return ${returning?.name ?? name}?`}
      description="It goes back to a draft. Everyone in the workspace can read your comment until it is submitted again."
      submitLabel="Return"
      isOpen={returning !== null}
      isPending={running !== null}
      onSubmit={submit}
      onClose={cancel}
    >
      <TextArea
        label="Comment"
        name="comment"
        description="What needs to change before it can be published"
        maxLength={COMMENT_MAX}
        value={comment}
        onChange={change}
        isInvalid={error !== undefined}
        errorMessage={error}
      />
    </ServiceDialog>
  );
}
