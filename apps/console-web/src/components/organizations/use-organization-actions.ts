import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { textOf } from '../../api/localized';
import { type Organization, restoreOrganization, retireOrganization } from '../../api/organizations';
import type { Notice } from '../service-clients/notice';
import { organizationFailure } from './organization-values';
import { refreshOrganizations } from './use-organizations';

type Change = 'retire' | 'restore';
const DONE: Readonly<Record<Change, string>> = { retire: 'Retired', restore: 'Restored' };

/** Which of the page's dialogs is open. */
type OpenDialog = 'edit' | 'retire' | null;

/** The page's actions: Edit details, Retire behind a confirmation and Restore, with what each leaves on the page. */
export function useOrganizationActions(organization: Organization) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const { mutate, isPending } = useMutation({
    mutationFn: (change: Change) =>
      change === 'retire' ? retireOrganization(organization.id) : restoreOrganization(organization.id),
  });
  const name = textOf(organization.prefLabel);
  const run = useCallback(
    (change: Change) => {
      const attempt = () =>
        mutate(change, {
          onSuccess: (changed) => {
            refreshOrganizations(queryClient, changed);
            setStatus(`${DONE[change]} ${name}.`);
          },
          onError: (error) => setNotice(organizationFailure(error, name, attempt)),
          onSettled: () => setDialog(null),
        });
      setNotice(null);
      attempt();
    },
    [mutate, name, queryClient],
  );
  return {
    dialog,
    status,
    notice,
    isPending,
    edit: useCallback(() => setDialog('edit'), []),
    askRetire: useCallback(() => setDialog('retire'), []),
    close: useCallback(() => setDialog(null), []),
    dismiss: useCallback(() => setNotice(null), []),
    retire: useCallback(() => run('retire'), [run]),
    restore: useCallback(() => run('restore'), [run]),
    onEdited: useCallback((edited: Organization) => {
      setDialog(null);
      setStatus(`Saved ${textOf(edited.prefLabel)}.`);
    }, []),
  };
}

export type OrganizationActions = ReturnType<typeof useOrganizationActions>;
