import { describe, expect, it } from 'vitest';

import {
  accessTuple,
  holderFilter,
  objectIdOf,
  objectOf,
  principalIdOf,
  roleNamed,
  roleTuple,
  type RoleName,
} from './roles.js';

// A role only known as RoleName, as a caller holding a variable has it: the types allow either form.
const unknownRole = (name: RoleName): RoleName => name;

const ID = '0b0e6a6e-0000-4000-8000-00000000000a';

describe('roles', () => {
  it('Should write role relations and check the derived can_access on the role’s object (KTD4)', () => {
    expect(roleTuple('console-admin', ID)).toEqual({ user: `user:${ID}`, relation: 'admin', object: 'console:sdg' });
    expect(roleTuple('portal-user', ID)).toEqual({ user: `user:${ID}`, relation: 'user', object: 'portal:sdg' });
    expect(accessTuple('console-admin', ID)).toEqual({
      user: `user:${ID}`,
      relation: 'can_access',
      object: 'console:sdg',
    });
    expect(holderFilter('portal-user', ID)).toEqual({ object: 'portal:sdg', relation: 'user', user: `user:${ID}` });
  });

  it('Should put console staff on console:sdg and each workspace role on the workspace the call names (KTD11)', () => {
    expect(roleTuple('console-staff', ID)).toEqual({ user: `user:${ID}`, relation: 'staff', object: 'console:sdg' });
    expect(roleTuple('workspace-admin', ID, 'w1')).toEqual({
      user: `user:${ID}`,
      relation: 'admin',
      object: 'workspace:w1',
    });
    expect(roleTuple('workspace-editor', ID, 'w1').relation).toBe('editor');
    expect(holderFilter('workspace-viewer', ID, 'w2')).toEqual({
      object: 'workspace:w2',
      relation: 'viewer',
      user: `user:${ID}`,
    });
  });

  it('Should refuse a workspace role without an object id, and a global role on another object', () => {
    expect(() => objectOf(unknownRole('workspace-admin'))).toThrow('Role workspace-admin needs an object id');
    expect(() => objectIdOf(unknownRole('console-admin'), 'w1')).toThrow('Role console-admin is on sdg only');
    expect(objectIdOf('portal-user')).toBe('sdg');
  });

  it('Should map a history row back to its role, and an OpenFGA user to a principal id', () => {
    expect(roleNamed('admin', 'console', 'sdg')).toBe('console-admin');
    expect(roleNamed('staff', 'workspace', 'w1')).toBeNull();
    expect(roleNamed('staff', 'console', 'sdg')).toBe('console-staff');
    expect(roleNamed('viewer', 'workspace', 'w1')).toBe('workspace-viewer');
    expect(roleNamed('admin', 'console', 'other')).toBeNull();
    expect(principalIdOf(`user:${ID}`)).toBe(ID);
    expect(principalIdOf('group:x')).toBeNull();
    // core-api writes only `user:<principalId>`; anything else could never name a principal (nor be queried as one).
    expect(principalIdOf('user:alice')).toBeNull();
    expect(principalIdOf('user:*')).toBeNull();
  });
});
