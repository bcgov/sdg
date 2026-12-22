import { Button } from '@repo/design-system/components/button';
import { Form } from '@repo/design-system/components/form';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useCallback, useState } from 'react';

import { ApiError } from '../../api/http';
import { editWorkspace, myWorkspacesQueryKey, type Workspace, workspaceQueryKey } from '../../api/workspaces';
import { failureNotice, NoticeAlert } from '../service-clients/notice';
import { NoAccess } from './no-access';
import { useWorkspaceAccess } from './use-workspace-access';

import styles from './workspace.module.css';

/** core-api's limits on a workspace's name and description. */
export const NAME_MAX = 100;
export const DESCRIPTION_MAX = 500;

/** What the form holds: both fields as typed. */
interface SettingsValues {
  readonly name: string;
  readonly description: string;
}

const refreshSwitcher = (queryClient: QueryClient) => queryClient.invalidateQueries({ queryKey: myWorkspacesQueryKey });

const isNameTaken = (error: unknown) => error instanceof ApiError && error.reason === 'name-taken';

/** The edit form: what was typed stays until core-api confirms it, and through a refusal. */
function useSettingsForm(workspace: Workspace) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<SettingsValues>({
    name: workspace.name,
    description: workspace.description ?? '',
  });
  const save = useMutation({
    mutationFn: (edit: SettingsValues) =>
      editWorkspace(workspace.id, { name: edit.name.trim(), description: edit.description.trim() }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(workspaceQueryKey(workspace.id), saved);
      await refreshSwitcher(queryClient);
    },
  });
  const { mutate, reset } = save;
  const setName = useCallback(
    (name: string) => {
      setValues((current) => ({ ...current, name }));
      reset();
    },
    [reset],
  );
  const setDescription = useCallback(
    (description: string) => setValues((current) => ({ ...current, description })),
    [],
  );
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      mutate(values);
    },
    [mutate, values],
  );
  return { values, setName, setDescription, submit, save };
}

function SettingsForm({ workspace }: Readonly<{ workspace: Workspace }>) {
  const { values, setName, setDescription, submit, save } = useSettingsForm(workspace);
  const retry = useCallback(() => save.mutate(values), [save, values]);
  const nameError = save.isError && isNameTaken(save.error) ? 'A workspace with this name already exists' : undefined;
  const notice = save.isError && !nameError ? failureNotice(save.error, workspace.name, retry) : null;
  return (
    <Form className={styles.form} onSubmit={submit}>
      <output className={styles.status} aria-label="Settings updates">
        {save.isSuccess && <InlineAlert variant="success" description="The workspace's details were saved." />}
      </output>
      {notice && <NoticeAlert notice={notice} />}
      <TextField
        label="Name"
        isRequired
        maxLength={NAME_MAX}
        value={values.name}
        onChange={setName}
        isInvalid={nameError !== undefined}
        errorMessage={nameError}
      />
      <TextArea
        label="Description"
        description="Optional: what the workspace is for"
        maxLength={DESCRIPTION_MAX}
        value={values.description}
        onChange={setDescription}
      />
      <div className={styles.actions}>
        <Button type="submit" isPending={save.isPending}>
          Save changes
        </Button>
      </div>
    </Form>
  );
}

/**
 * A workspace's Settings: its admins edit the name and description. Anyone else, or an archived workspace
 * opened read-only, gets the page's refusal in place; the sidebar doesn't offer it to them.
 */
export function SettingsPage({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const access = useWorkspaceAccess(workspaceId);
  if (!access) return null;
  if (!access.canManage) return <NoAccess reason="workspace-role-insufficient" workspaceId={workspaceId} />;
  return <SettingsForm workspace={access.workspace} />;
}
