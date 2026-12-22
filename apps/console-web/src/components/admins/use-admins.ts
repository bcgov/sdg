import { useMutation, useQueryClient } from '@tanstack/react-query';

import { grantAdmin, revokeAdmin } from '../../api/admins';
import { roleKeys } from '../role-history/use-role-history';
import type { ChangeAction } from './change-outcome';

interface AdminChange {
  readonly principalId: string;
  readonly reason: string;
}

/** A grant or revoke; any answer refetches the people list, the history and people's roles, which it may have changed. */
export function useAdminChange(action: ChangeAction) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ principalId, reason }: AdminChange) =>
      action === 'grant' ? grantAdmin(principalId, reason) : revokeAdmin(principalId, reason),
    onSettled: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}
