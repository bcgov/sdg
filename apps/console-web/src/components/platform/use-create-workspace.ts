import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useCallback, useState } from 'react';

import type { Person } from '../../api/feature-flags';
import { ApiError, apiErrorKind } from '../../api/http';
import type { WorkspaceRole } from '../../api/workspaces';
import type { Notice } from '../service-clients/notice';
import {
  type CreateOutcome,
  type CreateRequest,
  createWithMembers,
  type NewMember,
  splitFirstAdmin,
} from './create-with-members';
import { changeFailure } from './labels';
import { refreshAfterChange } from './queries';

export interface CreateErrors {
  name?: string;
  members?: string;
}

const NO_MEMBERS = 'Add at least one person to be the admin.';
const NO_ADMIN = 'Make at least one person an admin.';
const notConsole = (name: string) =>
  `${name} can't be the workspace's admin: only someone who has signed in to the console can. Choose someone else.`;

/** A 409 belongs to a field (a taken name, or an admin who isn't a console user); anything else to the whole form. */
function failure(
  error: unknown,
  { details: { name }, firstAdmin }: CreateRequest,
  retry: () => void,
): { errors: CreateErrors; notice: Notice | null } {
  const reason = error instanceof ApiError ? error.reason : undefined;
  if (apiErrorKind(error) === 'conflict' && reason === 'name-taken') {
    const reasons = error instanceof ApiError ? error.reasons : [];
    return { errors: { name: reasons.join(' ') || 'That name is taken.' }, notice: null };
  }
  if (reason === 'not-console-principal') {
    return { errors: { members: notConsole(firstAdmin.displayName) }, notice: null };
  }
  if (apiErrorKind(error) === 'invalid') {
    const description = error instanceof ApiError ? error.reasons.join(' ') : '';
    return { errors: {}, notice: { variant: 'danger', title: `${name} was not created`, description } };
  }
  return { errors: {}, notice: changeFailure(error, name, retry) };
}

type Report = (result: { errors: CreateErrors; notice: Notice | null }) => void;

/** Sends a create; a failure is reported for the form, and a retry from its notice sends the same input again. */
function useCreateRun(onCreated: (outcome: CreateOutcome) => void, report: Report) {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: createWithMembers,
    onSuccess: ({ workspace }) => refreshAfterChange(queryClient, workspace),
  });
  const run = useCallback(
    (request: CreateRequest) => {
      const attempt = () =>
        mutate(request, {
          onSuccess: onCreated,
          onError: (error) => report(failure(error, request, attempt)),
        });
      attempt();
    },
    [mutate, onCreated, report],
  );
  return { run, isPending };
}

/** The people picked: whoever is added while there is no admin becomes one, anyone after that an editor. */
function useNewMembers(onChange: () => void) {
  const [members, setMembers] = useState<readonly NewMember[]>([]);
  const change = useCallback(
    (update: (current: readonly NewMember[]) => readonly NewMember[]) => {
      setMembers(update);
      onChange();
    },
    [onChange],
  );
  const add = useCallback(
    (person: Person) =>
      change((current) => {
        const role = current.some((member) => member.role === 'admin') ? 'editor' : 'admin';
        return [...current, { person, role }];
      }),
    [change],
  );
  const setRole = useCallback(
    (principalId: string, role: WorkspaceRole) =>
      change((current) =>
        current.map((member) => (member.person.principalId === principalId ? { ...member, role } : member)),
      ),
    [change],
  );
  const remove = useCallback(
    (principalId: string) => change((current) => current.filter((member) => member.person.principalId !== principalId)),
    [change],
  );
  return { list: members, add, setRole, remove };
}

export type NewMembers = ReturnType<typeof useNewMembers>;

/** Form state for Create workspace: what was typed stays until core-api confirms the workspace. */
export function useCreateWorkspace(onCreated: (outcome: CreateOutcome) => void) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<CreateErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const clearMembersError = useCallback(() => setErrors(({ members: _cleared, ...kept }) => kept), []);
  const members = useNewMembers(clearMembersError);
  const report = useCallback<Report>((result) => {
    setErrors(result.errors);
    setNotice(result.notice);
  }, []);
  const { run, isPending } = useCreateRun(onCreated, report);
  const trimmed = name.trim();
  const { list } = members;

  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!trimmed) return;
      const { firstAdmin, others } = splitFirstAdmin(list);
      if (!firstAdmin) {
        report({ errors: { members: list.length === 0 ? NO_MEMBERS : NO_ADMIN }, notice: null });
        return;
      }
      report({ errors: {}, notice: null });
      const about = description.trim();
      run({ details: { name: trimmed, ...(about ? { description: about } : {}) }, firstAdmin, others });
    },
    [trimmed, description, list, run, report],
  );
  const changeName = useCallback((value: string) => {
    setName(value);
    setErrors(({ name: _cleared, ...kept }) => kept);
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  const canSubmit = trimmed !== '';
  return {
    name,
    changeName,
    description,
    setDescription,
    members,
    errors,
    notice,
    isPending,
    canSubmit,
    submit,
    dismiss,
  };
}
