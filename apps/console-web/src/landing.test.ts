import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MyWorkspace, MyWorkspaces } from './api/workspaces';
import { LAST_WORKSPACE_KEY, landingFor, readLastWorkspace, storeLastWorkspace } from './landing';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const HOUSING = '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f';
const GRANTS = '8a7e4d2f-3b5c-4d9e-8f1a-2b3c4d5e6f7a';
const PARKS = '9b8f5e3a-4c6d-4e0f-9a2b-3c4d5e6f7a8b';

const workspace = (id: string, name: string): MyWorkspace => ({
  id,
  name,
  role: 'editor',
  viaPlatform: false,
  memberRole: 'editor',
});

const staff = (...workspaces: MyWorkspace[]): MyWorkspaces => ({ isPlatformAdmin: false, workspaces });
const admin = (...workspaces: MyWorkspace[]): MyWorkspaces => ({ isPlatformAdmin: true, workspaces });

describe('the landing (KTD19)', () => {
  it('sends staff with no workspace to the "ask a workspace admin" page (R12)', () => {
    expect(landingFor(staff(), null)).toEqual({ kind: 'no-workspace' });
  });

  it('sends a platform admin with no workspace to Platform › Dashboard (R29)', () => {
    expect(landingFor(admin(), null)).toEqual({ kind: 'dashboard' });
  });

  it('chooses the last-used workspace while it is still active, for staff and admins alike', () => {
    const list = [workspace(GRANTS, 'Grants'), workspace(HOUSING, 'Housing')];
    expect(landingFor(staff(...list), HOUSING)).toEqual({ kind: 'workspace', workspaceId: HOUSING });
    expect(landingFor(admin(...list), HOUSING)).toEqual({ kind: 'workspace', workspaceId: HOUSING });
  });

  it('falls back past an archived last-used workspace: staff to their first, admins to the Dashboard', () => {
    // Archived workspaces leave `console/me/workspaces`, so Parks is simply not in the list.
    const list = [workspace(GRANTS, 'Grants'), workspace(HOUSING, 'Housing')];
    expect(landingFor(staff(...list), PARKS)).toEqual({ kind: 'workspace', workspaceId: GRANTS });
    expect(landingFor(admin(...list), PARKS)).toEqual({ kind: 'dashboard' });
  });

  it('skips the workspace just refused, so the next-workspace link never points back at it (R31)', () => {
    const list = [workspace(GRANTS, 'Grants'), workspace(HOUSING, 'Housing')];
    expect(landingFor(staff(...list), GRANTS, GRANTS)).toEqual({ kind: 'workspace', workspaceId: HOUSING });
    expect(landingFor(staff(workspace(GRANTS, 'Grants')), null, GRANTS)).toEqual({ kind: 'no-workspace' });
  });
});

describe('the last-used workspace', () => {
  it('is kept in localStorage', () => {
    storeLastWorkspace(HOUSING);
    expect(localStorage.getItem(LAST_WORKSPACE_KEY)).toBe(HOUSING);
    expect(readLastWorkspace()).toBe(HOUSING);
  });

  it('reads as nothing stored when localStorage throws', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    expect(readLastWorkspace()).toBeNull();
  });
});
