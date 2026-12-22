import { describe, expect, it } from 'vitest';

import { currentTuples, landed, pushCurrent, readBackFilter } from './role-push.js';
import { roleTuple, WORKSPACE_ROLE_NAMES } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const W = '7c1e0000-0000-4000-8000-000000000001';

describe('role push (KTD2)', () => {
  it('Should push a change from editor to viewer as one write: viewer written, editor and admin deleted', async () => {
    const fga = new FakeAuthzClient();
    fga.add(roleTuple('workspace-editor', ADA, W));

    const target = { role: 'workspace-viewer', principalId: ADA, objectId: W, held: 'workspace-viewer' } as const;
    expect(await pushCurrent(fga, target)).toBe('applied');

    expect(fga.calls).toEqual([
      {
        operation: 'write',
        argument: {
          writes: [roleTuple('workspace-viewer', ADA, W)],
          deletes: [roleTuple('workspace-admin', ADA, W), roleTuple('workspace-editor', ADA, W)],
        },
      },
    ]);
    expect(fga.has(roleTuple('workspace-editor', ADA, W))).toBe(false);
    expect(fga.has(roleTuple('workspace-viewer', ADA, W))).toBe(true);
  });

  it('Should delete every workspace role of a removed member, and only the role itself for a global one', () => {
    expect(currentTuples({ role: 'workspace-admin', principalId: ADA, objectId: W, held: null })).toEqual({
      deletes: WORKSPACE_ROLE_NAMES.map((role) => roleTuple(role, ADA, W)),
    });
    expect(currentTuples({ role: 'console-admin', principalId: ADA, held: 'console-admin' })).toEqual({
      writes: [roleTuple('console-admin', ADA)],
    });
    expect(currentTuples({ role: 'portal-user', principalId: ADA, held: null })).toEqual({
      deletes: [roleTuple('portal-user', ADA)],
    });
  });

  it('Should read back the member’s tuples on the workspace, or the one global tuple', () => {
    expect(readBackFilter({ role: 'workspace-viewer', principalId: ADA, objectId: W })).toEqual({
      object: `workspace:${W}`,
      user: `user:${ADA}`,
    });
    expect(readBackFilter({ role: 'console-admin', principalId: ADA })).toEqual({
      object: 'console:sdg',
      relation: 'admin',
      user: `user:${ADA}`,
    });
  });

  it('Should tell a landed change from one that has not', () => {
    const viewer = roleTuple('workspace-viewer', ADA, W);
    const editor = roleTuple('workspace-editor', ADA, W);
    expect(landed([viewer], { writes: [viewer], deletes: [editor] })).toBe(true);
    expect(landed([viewer, editor], { writes: [viewer], deletes: [editor] })).toBe(false);
    expect(landed([], { writes: [viewer] })).toBe(false);
  });

  it.each([
    ['refused', 'refused'],
    ['lost', 'unconfirmed'],
    ['landed', 'applied'],
  ] as const)('Should answer a write that is %s as %s', async (behaviour, expected) => {
    const fga = new FakeAuthzClient();
    fga.queueWrites(behaviour);
    expect(await pushCurrent(fga, { role: 'console-admin', principalId: ADA, held: 'console-admin' })).toBe(expected);
  });
});
