import type { TableConfig, TableState } from '@repo/design-system/components/data-table';

import type { RoleHistoryQuery } from '../../api/role-history';
import { HISTORY_CONFIG } from '../feature-flags/table-search';

/** The history pages through cursors (event ids), as a flag's history does; its params carry the `h.` prefix. */
export const ROLE_HISTORY_CONFIG: TableConfig = HISTORY_CONFIG;
export { HISTORY_PREFIX as ROLE_HISTORY_PREFIX } from '../feature-flags/table-search';

export function roleHistoryQuery(state: TableState, principalId?: string): RoleHistoryQuery {
  const { cursor } = state;
  return {
    limit: state.pageSize,
    before: cursor && 'before' in cursor ? cursor.before : undefined,
    after: cursor && 'after' in cursor ? cursor.after : undefined,
    ...(principalId ? { principalId } : {}),
  };
}
