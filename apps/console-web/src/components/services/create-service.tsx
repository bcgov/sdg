import { Button } from '@repo/design-system/components/button';
import { TextField } from '@repo/design-system/components/text-field';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';

import { ApiError, apiErrorKind } from '../../api/http';
import { toLocalized } from '../../api/localized';
import { createService } from '../../api/services';
import { PageActions } from '../page-header';
import { changeFailure } from '../platform/labels';
import { type Notice, NoticeAlert } from '../service-clients/notice';
import { ServiceDialog } from './service-dialog';
import { refreshServices } from './use-services';

/** core-api's limit on a service's name. */
const NAME_MAX = 150;

/** A 400 is about the name, the only thing sent; its messages start with the property's path. */
const nameRefusal = (error: unknown) =>
  error instanceof ApiError && apiErrorKind(error) === 'invalid'
    ? error.reasons.map((reason) => reason.replace(/^[\w.]+: /, '')).join(' ')
    : undefined;

/** The form's state. What was typed stays until core-api has created the service, whose form then opens. */
function useCreateService(workspaceId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const { mutate, isPending } = useMutation({
    mutationFn: (en: string) => createService(workspaceId, { en }),
  });
  const submit = useCallback(() => {
    const typed = toLocalized(name)?.en;
    setNotice(null);
    setNameError(typed ? undefined : 'Enter a name.');
    if (!typed) return;
    const attempt = () =>
      mutate(typed, {
        onSuccess: (created) => {
          refreshServices(queryClient, workspaceId, created);
          const params = { workspaceId, serviceId: created.id };
          void navigate({ to: '/w/$workspaceId/services/$serviceId/edit', params });
        },
        onError: (error) => {
          const refused = nameRefusal(error);
          setNameError(refused);
          setNotice(refused ? null : changeFailure(error, typed, attempt));
        },
      });
    attempt();
  }, [mutate, name, navigate, queryClient, workspaceId]);
  const change = useCallback((value: string) => {
    setName(value);
    setNameError(undefined);
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  return { name, nameError, notice, isPending, submit, change, dismiss };
}

/** The Create service button and its dialog, which asks only for the name: the rest belongs in the form it opens. */
export function CreateServiceAction({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const [isOpen, setOpen] = useState(false);
  const { name, nameError, notice, isPending, submit, change, dismiss } = useCreateService(workspaceId);
  const open = useCallback(() => {
    change('');
    dismiss();
    setOpen(true);
  }, [change, dismiss]);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <PageActions>
        <Button size="small" onPress={open}>
          Create service
        </Button>
      </PageActions>
      <ServiceDialog
        title="Create service"
        description="It starts as a draft that only this workspace can see. You add the rest of the guide next."
        submitLabel="Create service"
        isOpen={isOpen}
        isPending={isPending}
        onSubmit={submit}
        onClose={close}
      >
        <TextField
          label="Name"
          name="name"
          description="As residents would look for it"
          maxLength={NAME_MAX}
          value={name}
          onChange={change}
          isInvalid={nameError !== undefined}
          errorMessage={nameError}
        />
        {notice && <NoticeAlert notice={notice} onDismiss={dismiss} />}
      </ServiceDialog>
    </>
  );
}
