import { describe, expect, it } from 'vitest';

import { accessTuple, roleTuple } from '../roles.js';
import { FakeAuthzClient } from './fake-authz.client.js';
import { modelFixture } from './model-cases.js';

const ID = '0b0e6a6e-0000-4000-8000-00000000000a';

describe('FakeAuthzClient', () => {
  it('Should allow can_access only to a holder of the role relation, and answer unavailable when switched off', async () => {
    const fga = new FakeAuthzClient();
    expect(await fga.check(accessTuple('console-admin', ID))).toBe('denied');

    expect(await fga.write({ writes: [roleTuple('console-admin', ID)] })).toBe('applied');
    expect(await fga.check(accessTuple('console-admin', ID))).toBe('allowed');
    expect(await fga.check(accessTuple('portal-user', ID))).toBe('denied');

    fga.available = false;
    expect(await fga.check(accessTuple('console-admin', ID))).toBe('unavailable');
  });

  it('Should read by object, relation and user, and play queued write answers', async () => {
    const fga = new FakeAuthzClient();
    fga.add(roleTuple('console-admin', ID));
    fga.add(roleTuple('portal-user', ID));

    expect(await fga.read({ object: 'console:sdg', relation: 'admin' })).toEqual({
      status: 'ok',
      tuples: [roleTuple('console-admin', ID)],
    });
    expect(await fga.read({ object: 'portal:', user: `user:${ID}` })).toMatchObject({
      tuples: [{ object: 'portal:sdg' }],
    });

    fga.queueWrites('refused', 'lost');
    expect(await fga.write({ deletes: [roleTuple('portal-user', ID)] })).toBe('refused');
    expect(await fga.write({ deletes: [roleTuple('portal-user', ID)] })).toBe('unknown');
    expect(fga.has(roleTuple('portal-user', ID))).toBe(true);

    fga.failReads(1);
    expect(await fga.read({ object: 'portal:sdg' })).toEqual({ status: 'unavailable' });
  });

  describe('derives the model’s relations from stored tuples (KTD16)', () => {
    const { tuples, cases } = modelFixture('fake');
    const fga = new FakeAuthzClient();
    for (const tuple of tuples) fga.add(tuple);

    it.each(cases)('$name', async ({ user, object, expect: relations }) => {
      const answers = Object.fromEntries(
        await Promise.all(
          Object.keys(relations).map(async (relation) => [
            relation,
            (await fga.check({ user, relation, object })) === 'allowed',
          ]),
        ),
      );
      expect(answers).toEqual(relations);
    });
  });
});
