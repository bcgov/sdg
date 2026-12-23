import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createOrganization,
  createService,
  fullContent,
  saveDraft,
  servicesPath,
  takeStep,
} from '../../src/testing/services.js';
import { createWorkspace, WORKSPACES } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const MISSING = '00000000-0000-4000-8000-000000000000';
const path = (service: ConsoleService, rest = '') => servicesPath(service.workspaceId, `/${service.id}${rest}`);

/** Archiving a workspace that holds services, and moving them to another (R25, R26). */
describe('Archiving workspaces and moving services', () => {
  let t: TestApp;
  let admin: SignedIn;
  let office: string;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.signInConsoleAdmin({ sub: 'archive-admin' });
    office = await createOrganization(t, 'Parks office');
  });

  afterAll(() => t.close());

  const workspace = (name: string) => createWorkspace(t, admin.token, name, admin.principalId);
  const archive = (id: string) => send(t, 'POST', `${WORKSPACES}/${id}/archive`, admin.token);
  const move = (service: ConsoleService, workspaceId?: string) =>
    send(t, 'POST', path(service, '/move'), admin.token, { workspaceId });
  const post = async (service: ConsoleService, step: string): Promise<ConsoleService> =>
    (await send(t, 'POST', path(service, `/${step}`), admin.token)).body;
  const publish = async (workspaceId: string, name: string) => {
    const saved = await saveDraft(t, admin.token, await createService(t, admin.token, workspaceId, name), {
      ...fullContent(office),
      name: { en: name },
    });
    return takeStep(t, admin.token, saved, 'publish');
  };
  const read = async (service: ConsoleService) => (await send(t, 'GET', path(service), admin.token)).body;
  const history = async (service: ConsoleService) =>
    (await send(t, 'GET', path(service, '/history'), admin.token)).body.items;

  it('Should refuse to archive a workspace while it has a published service, until that is moved (R25, R26, AE6)', async () => {
    const [from, to] = [await workspace('Parks'), await workspace('Recreation')];
    const live = await publish(from, 'Camping pass');
    await createService(t, admin.token, from, 'Unfinished');
    // Its draft has another name: the refusal names what residents see.
    await saveDraft(t, admin.token, await post(live, 'draft'), { name: { en: 'Renamed' } });

    const refused = await archive(from);
    expect([refused.status, refused.body]).toEqual([
      409,
      {
        statusCode: 409,
        error: 'Conflict',
        message: expect.any(String),
        reason: 'workspace-has-published-services',
        services: [{ id: live.id, name: 'Camping pass' }],
      },
    ]);
    const still = await send(t, 'GET', `${WORKSPACES}/${from}`, admin.token);
    expect(still.body.status).toBe('active');

    const guide = () => send(t, 'GET', `/api/v1/shared/services/${live.id}`, undefined);
    const before = await guide();
    expect((await move(live, to)).status).toBe(200);
    expect((await archive(from)).body.status).toBe('archived');
    const after = await guide();
    expect([after.status, after.body]).toEqual([200, before.body]);
  });

  it('Should name every published service in the refusal, by name, and archive once all are unpublished (R25)', async () => {
    const id = await workspace('Several');
    const [second, first] = [await publish(id, 'boating'), await publish(id, 'Angling')];
    expect((await archive(id)).body.services.map(({ name }: { name: string }) => name)).toEqual(['Angling', 'boating']);
    await post(first, 'unpublish');
    expect((await archive(id)).body.services).toEqual([{ id: second.id, name: 'boating' }]);
    await post(second, 'unpublish');
    expect((await archive(id)).status).toBe(200);
  });

  it('Should move a service with its draft, versions and history, and record both workspaces (R26, R22)', async () => {
    const [from, to] = [await workspace('Source'), await workspace('Destination')];
    const live = await publish(from, 'Travelling');
    const open = await post(live, 'draft');
    const before = await history(live);

    const res = await move(open, to);
    expect([res.status, res.body]).toEqual([200, { ...open, workspaceId: to, updatedAt: expect.any(String) }]);
    expect((await send(t, 'GET', path(open), admin.token)).status).toBe(404);
    expect(await read(res.body)).toEqual(res.body);
    const [moved, ...earlier] = await history(res.body);
    expect(moved).toMatchObject({
      kind: 'moved',
      before: 'Source',
      after: 'Destination',
      actor: { id: admin.principalId },
      versionId: null,
    });
    expect(earlier).toEqual(before);
  });

  it('Should refuse to move a service into an archived, unknown or missing workspace, or out of an archived one', async () => {
    const [from, to] = [await workspace('Stays'), await workspace('Closed')];
    const service = await createService(t, admin.token, from, 'Staying');
    const stranded = await createService(t, admin.token, to, 'Stranded');
    await archive(to);
    const refused = [
      await move(service, to),
      await move(service, MISSING),
      await move(service),
      await move(stranded, from),
    ];
    expect(refused.map((res) => [res.status, res.body.reason])).toEqual([
      [409, 'destination-archived'],
      [404, undefined],
      [400, undefined],
      [403, 'workspace-archived'],
    ]);
    expect(await read(service)).toEqual(service);
  });

  it('Should leave a service moved to its own workspace as it is, and record nothing', async () => {
    const service = await createService(t, admin.token, await workspace('Same'), 'Here');
    const res = await move(service, service.workspaceId);
    expect([res.status, res.body]).toEqual([200, service]);
    expect(await history(service)).toHaveLength(1);
  });
});
