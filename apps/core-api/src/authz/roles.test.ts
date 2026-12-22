import { describe, expect, it } from 'vitest';

import { accessTuple, holderFilter, principalIdOf, roleNamed, roleTuple } from './roles.js';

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

  it('Should map a history row back to its role, and an OpenFGA user to a principal id', () => {
    expect(roleNamed('admin', 'console', 'sdg')).toBe('console-admin');
    expect(roleNamed('staff', 'workspace', 'w1')).toBeNull();
    expect(principalIdOf(`user:${ID}`)).toBe(ID);
    expect(principalIdOf('group:x')).toBeNull();
  });
});
