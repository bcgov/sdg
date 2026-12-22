import { Button } from '@repo/design-system/components/button';
import { Form } from '@repo/design-system/components/form';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useMutation } from '@tanstack/react-query';
import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';

import { ApiError, apiErrorKind } from '../../api/http';
import { editWorkspace } from '../../api/platform-workspaces';
import type { Workspace } from '../../api/workspaces';
import { FormDialog } from '../feature-flags/form-dialog';
import { type Notice, NoticeAlert } from '../service-clients/notice';
import { changeFailure } from './labels';

import styles from './platform.module.css';

interface EditFormProps {
  workspace: Workspace;
  onSaved: (workspace: Workspace) => void;
  onPendingChange: (isPending: boolean) => void;
  onCancel: () => void;
}

/** A taken name is the name field's error (R14); anything else is the form's. */
function failure(error: unknown, name: string, retry: () => void): { nameError?: string; notice: Notice | null } {
  if (error instanceof ApiError && error.reason === 'name-taken') {
    return { nameError: error.reasons.join(' ') || 'That name is taken.', notice: null };
  }
  if (apiErrorKind(error) === 'invalid') {
    const description = error instanceof ApiError ? error.reasons.join(' ') : '';
    return { notice: { variant: 'danger', title: `${name} was not saved`, description } };
  }
  return { notice: changeFailure(error, name, retry) };
}

/** The form's state: what was typed stays until core-api confirms the change. */
function useEditDetails(workspace: Workspace, onSaved: (workspace: Workspace) => void) {
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const { mutate, isPending } = useMutation({
    mutationFn: () => editWorkspace(workspace.id, { name: name.trim(), description: description.trim() || null }),
  });
  const save = useCallback(() => {
    const attempt = () =>
      mutate(undefined, {
        onSuccess: onSaved,
        onError: (error) => {
          const result = failure(error, workspace.name, attempt);
          setNameError(result.nameError);
          setNotice(result.notice);
        },
      });
    attempt();
  }, [mutate, onSaved, workspace.name]);
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      setNotice(null);
      if (name.trim() === '') setNameError('Enter a name.');
      else save();
    },
    [name, save],
  );
  const changeName = useCallback((value: string) => {
    setName(value);
    setNameError(undefined);
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  return { name, description, nameError, notice, isPending, submit, changeName, setDescription, dismiss };
}

/** The name and description (R14). A taken name is the name field's error. */
function EditDetailsForm({ workspace, onSaved, onPendingChange, onCancel }: Readonly<EditFormProps>) {
  const { name, description, nameError, notice, isPending, submit, changeName, setDescription, dismiss } =
    useEditDetails(workspace, onSaved);
  useEffect(() => onPendingChange(isPending), [isPending, onPendingChange]);
  return (
    <Form className={styles.form} validationBehavior="aria" onSubmit={submit}>
      <TextField
        label="Name"
        name="name"
        maxLength={100}
        value={name}
        onChange={changeName}
        isInvalid={nameError !== undefined}
        errorMessage={nameError}
      />
      <TextArea
        label="Description (optional)"
        name="description"
        maxLength={500}
        value={description}
        onChange={setDescription}
      />
      {notice && <NoticeAlert notice={notice} onDismiss={dismiss} />}
      <div className={styles.formActions}>
        <Button type="submit" isPending={isPending}>
          Save
        </Button>
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}

interface EditDetailsDialogProps {
  workspace: Workspace;
  isOpen: boolean;
  onSaved: (workspace: Workspace) => void;
  onClose: () => void;
}

/** Edit details (R14, R26): the workspace's name and description, in a dialog. */
export function EditDetailsDialog({ workspace, isOpen, onSaved, onClose }: Readonly<EditDetailsDialogProps>) {
  const [isPending, setPending] = useState(false);
  return (
    <FormDialog title="Edit details" isOpen={isOpen} isPending={isPending} onClose={onClose}>
      <EditDetailsForm workspace={workspace} onSaved={onSaved} onPendingChange={setPending} onCancel={onClose} />
    </FormDialog>
  );
}
