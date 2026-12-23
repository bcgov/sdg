import type { Member } from '../api/members';
import type { MyWorkspace, WorkspaceRole } from '../api/workspaces';
import { ADMIN, type FakeConsoleApi, fakeConsoleApi } from './fake-console-api';
import { type FakePerson, member, PAT, PRIYA, TAYLOR } from './fake-members';
import { HOUSING, mine, workspaceRead } from './fake-workspaces';

/** The signed-in caller as a person the member routes know. */
export const ADA: FakePerson = { principalId: ADMIN.id, displayName: ADMIN.name, email: ADMIN.email };

export const membersPath = `/w/${HOUSING.id}/members`;
export const MEMBERS_API = `/api/v1/console/workspaces/${HOUSING.id}/members`;

interface HousingOptions {
  /** The caller's entries in `console/me/workspaces`; by default Housing Supports with `role`. */
  readonly mine?: MyWorkspace[];
  readonly isPlatformAdmin?: boolean;
}

/**
 * Housing Supports with the caller (Ada) holding `role` beside `others`, whose read carries their admins and count,
 * and the console's people: Ada, Priya, Pat and Taylor. Pass `role` null for a caller with no row of their own.
 */
export function housingWith(
  role: WorkspaceRole | null,
  others: Member[],
  { mine: entries, isPlatformAdmin = false }: HousingOptions = {},
): FakeConsoleApi {
  const rows = role ? [member(ADA, role), ...others] : others;
  const active = rows.filter((row) => row.pending !== 'removal');
  return fakeConsoleApi({
    myWorkspaces: { isPlatformAdmin, workspaces: entries ?? (role ? [mine(HOUSING, role)] : []) },
    workspaces: [
      workspaceRead(HOUSING, {
        memberCount: active.length,
        admins: active
          .filter((row) => row.role === 'admin')
          .map(({ principalId, displayName }) => ({ principalId, displayName })),
      }),
    ],
    members: { [HOUSING.id]: rows },
    people: [ADA, PRIYA, PAT, TAYLOR],
  });
}
