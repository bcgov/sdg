import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useCallback, useState } from 'react';

import type { Person } from '../../api/feature-flags';
import { ApiError, apiErrorKind } from '../../api/http';
import { createWorkspace, type CreatedWorkspace, type NewWorkspace } from '../../api/platform-workspaces';
import type { Notice } from '../service-clients/notice';
import { changeFailure } from './labels';
import { refreshAfterChange } from './queries';

export interface CreateErrors {
  name?: string;
  firstAdmin?: string;
}

const CHOOSE_ADMIN = 'Choose the first workspace admin.';
const NOT_CONSOLE = 'Only someone who has signed in to the console can be a workspace admin. Choose someone else.';

/** A 409 belongs to a field (a taken name, or an admin who isn't a console user); anything else to the whole form. */
function failure(error: unknown, name: string, retry: () => void): { errors: CreateErrors; notice: Notice | null } {
  const reason = error instanceof ApiError ? error.reason : undefined;
  if (apiErrorKind(error) === 'conflict' && reason === 'name-taken') {
    const reasons = error instanceof ApiError ? error.reasons : [];
    return { errors: { name: reasons.join(' ') || 'That name is taken.' }, notice: null };
  }
  if (reason === 'not-console-principal') return { errors: { firstAdmin: NOT_CONSOLE }, notice: null };
  if (apiErrorKind(error) === 'invalid') {
    const description = error instanceof ApiError ? error.reasons.join(' ') : '';
    return { errors: {}, notice: { variant: 'danger', title: `${name} was not created`, description } };
  }
  return { errors: {}, notice: changeFailure(error, name, retry) };
}

type Report = (result: { errors: CreateErrors; notice: Notice | null }) => void;

/** Sends a create; a failure is reported for the form, and a retry from its notice sends the same input again. */
function useCreateRun(onCreated: (created: CreatedWorkspace, firstAdmin: Person) => void, report: Report) {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: createWorkspace,
    onSuccess: (created) => refreshAfterChange(queryClient, created.workspace),
  });
  const run = useCallback(
    (input: NewWorkspace, admin: Person) => {
      const attempt = () =>
        mutate(input, {
          onSuccess: (created) => onCreated(created, admin),
          onError: (error) => report(failure(error, input.name, attempt)),
        });
      attempt();
    },
    [mutate, onCreated, report],
  );
  return { run, isPending };
}

/** Form state for Create workspace (R14): what was typed stays until core-api confirms the workspace. */
export function useCreateWorkspace(onCreated: (created: CreatedWorkspace, firstAdmin: Person) => void) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [firstAdmin, setFirstAdmin] = useState<Person | null>(null);
  const [errors, setErrors] = useState<CreateErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const report = useCallback<Report>((result) => {
    setErrors(result.errors);
    setNotice(result.notice);
  }, []);
  const { run, isPending } = useCreateRun(onCreated, report);

  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = name.trim();
      const found: CreateErrors = {
        ...(trimmed ? {} : { name: 'Enter a name.' }),
        ...(firstAdmin ? {} : { firstAdmin: CHOOSE_ADMIN }),
      };
      report({ errors: found, notice: null });
      if (!firstAdmin || Object.keys(found).length > 0) return;
      const about = description.trim();
      const input = { name: trimmed, ...(about ? { description: about } : {}) };
      run({ ...input, firstAdminPrincipalId: firstAdmin.principalId }, firstAdmin);
    },
    [name, description, firstAdmin, run, report],
  );
  const changeName = useCallback((value: string) => {
    setName(value);
    setErrors(({ name: _cleared, ...kept }) => kept);
  }, []);
  const chooseAdmin = useCallback((person: Person | null) => {
    setFirstAdmin(person);
    setErrors(({ firstAdmin: _cleared, ...kept }) => kept);
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  const values = { name, description, firstAdmin };
  return {
    values,
    errors,
    notice,
    isPending,
    submit,
    changeName,
    changeDescription: setDescription,
    chooseAdmin,
    dismiss,
  };
}
