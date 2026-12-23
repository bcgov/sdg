import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterContextProvider } from '@tanstack/react-router';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { createQueryClient } from '../../api/query-client';
import type { Workspace, WorkspaceRole } from '../../api/workspaces';
import { createAppRouter } from '../../router';
import { fakeConsoleApi } from '../../test-support/fake-console-api';
import { HOUSING, mine, workspaceRead } from '../../test-support/fake-workspaces';
import { useWorkspaceAccess } from './use-workspace-access';

async function accessOf(role: WorkspaceRole, status: Workspace['status']) {
  fakeConsoleApi({
    myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(HOUSING, role)] },
    workspaces: [workspaceRead(HOUSING, { status })],
  });
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: [`/w/${HOUSING.id}/overview`] });
  const router = createAppRouter({ queryClient, history });
  const wrapper = ({ children }: Readonly<{ children: ReactNode }>) => (
    <QueryClientProvider client={queryClient}>
      <RouterContextProvider router={router}>{children}</RouterContextProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useWorkspaceAccess(HOUSING.id), { wrapper });
  await waitFor(() => expect(result.current).not.toBeNull());
  return result.current;
}

describe('what a role may do in a workspace (R15)', () => {
  it.each([
    ['admin', 'active', { canEdit: true, canManage: true }],
    ['editor', 'active', { canEdit: true, canManage: false }],
    ['viewer', 'active', { canEdit: false, canManage: false }],
    ['admin', 'archived', { canEdit: false, canManage: false }],
    ['editor', 'archived', { canEdit: false, canManage: false }],
  ] as const)('an %s of an %s workspace: %o', async (role, status, access) => {
    expect(await accessOf(role, status)).toMatchObject(access);
  });
});
