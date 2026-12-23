import { serviceEvents, services, serviceVersions, workspaces } from '@repo/database';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createOrganization,
  createService,
  fullContent,
  openVersion,
  publishDirectly,
  saveDraft,
  servicesPath,
  unpublishDirectly,
} from '../../src/testing/services.js';
import { createWorkspace, grantMember, setSelfService, signInStaff } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const MISSING = '00000000-0000-4000-8000-000000000000';

const path = (service: ConsoleService, rest = '') => servicesPath(service.workspaceId, `/${service.id}${rest}`);

/** A service and its drafts: create, read, start, save, discard and delete (R13, R15, R18, R19, R23, R34). */
describe('Service drafts', () => {
  let t: TestApp;
  let admin: SignedIn;
  let editor: SignedIn;
  let parks: string;
  let housing: string;

  beforeAll(async () => {
    t = await createTestApp();
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'drafts-admin' });
    editor = await signInStaff(t, 'drafts-editor', 'Priya Editor');
    parks = await createWorkspace(t, admin.token, 'Parks', admin.principalId);
    housing = await createWorkspace(t, admin.token, 'Housing', admin.principalId);
    await grantMember(t, parks, editor.principalId, 'workspace-editor');
  });

  afterAll(() => t.close());

  const read = async (service: ConsoleService): Promise<ConsoleService> => {
    const res = await send(t, 'GET', path(service), editor.token);
    expect(res.status).toBe(200);
    return res.body;
  };
  const save = (service: ConsoleService, name: string) =>
    send(t, 'PUT', path(service, '/draft'), editor.token, { ...openVersion(service), content: { name: { en: name } } });
  const discard = (service: ConsoleService, { versionId, revision } = openVersion(service)) =>
    send(t, 'DELETE', path(service, `/draft?versionId=${versionId}&revision=${revision}`), editor.token);
  const remove = (service: ConsoleService) => {
    const { id, revision } = (service.open ?? service.published)!;
    return send(t, 'DELETE', path(service, `?versionId=${id}&revision=${revision}`), editor.token);
  };
  const start = (service: ConsoleService) => send(t, 'POST', path(service, '/draft'), editor.token);
  const create = (name: string) => createService(t, editor.token, parks, name);
  /** A service whose first version, holding every section, is published. */
  const published = async (name: string): Promise<ConsoleService> => {
    const content = { ...fullContent(await createOrganization(t, `${name} office`)), name: { en: name } };
    const saved = await saveDraft(t, editor.token, await create(name), content);
    await publishDirectly(t, saved);
    return read(saved);
  };
  const events = async ({ id }: ConsoleService) => {
    const rows = await t.database.db
      .select()
      .from(serviceEvents)
      .where(eq(serviceEvents.serviceId, id))
      .orderBy(asc(serviceEvents.id));
    return rows.map((row) => [row.kind, row.serviceName, row.actorPrincipalId, row.actorName, row.versionId]);
  };
  const byEditor = () => [editor.principalId, 'Priya Editor'];

  it('Should create a service from a name, as a manual draft written by the caller (R13, R15, R22)', async () => {
    const service = await create('Fishing licence');
    const person = { id: editor.principalId, name: 'Priya Editor' };
    expect(service).toMatchObject({
      workspaceId: parks,
      sourceType: 'manual',
      status: 'unpublished',
      state: 'draft',
      deletable: true,
      firstPublishedAt: null,
      published: null,
      open: {
        revision: 1,
        state: 'draft',
        returnComment: null,
        createdBy: person,
        editedBy: person,
        publishedAt: null,
        content: { name: { en: 'Fishing licence' } },
      },
    });
    expect(await events(service)).toEqual([['created', 'Fishing licence', ...byEditor(), service.open?.id]]);
  });

  it('Should refuse to create a service with a source type (R13)', async () => {
    const before = await t.database.db.$count(services);
    const refused = await Promise.all(
      [{ sourceType: 'external' }, { sdg: { sourceType: 'external' } }].map((extra) =>
        send(t, 'POST', servicesPath(parks), editor.token, { name: { en: 'Fetched' }, ...extra }),
      ),
    );
    expect(refused.map((res) => res.status)).toEqual([400, 400]);
    expect(await t.database.db.$count(services)).toBe(before);
  });

  it('Should delete a service that was never published, and keep its history (R23, AE5)', async () => {
    const service = await create('Abandoned');
    const res = await remove(service);
    expect([res.status, res.text]).toEqual([204, '']);
    expect((await send(t, 'GET', path(service), editor.token)).status).toBe(404);
    expect(await events(service)).toEqual([
      ['created', 'Abandoned', ...byEditor(), service.open?.id],
      ['deleted', 'Abandoned', ...byEditor(), null],
    ]);
  });

  it('Should refuse to delete a draft someone has saved since the caller read it (R34)', async () => {
    const opened = await create('Shared');
    const saved = await save(opened, 'Shared, and finished');
    const stale = await remove(opened);
    expect([stale.status, stale.body.reason]).toEqual([409, 'draft-changed']);
    expect((await read(opened)).open).toEqual(saved.body.open);
    const unnamed = await send(t, 'DELETE', path(opened), editor.token);
    expect(unnamed.status).toBe(400);
  });

  it('Should refuse to delete a service that was published, live or not (R23, AE5)', async () => {
    const service = await published('Kept');
    const live = await remove(service);
    await unpublishDirectly(t, service.id);
    const unpublished = await remove(service);
    expect([live, unpublished].map((res) => [res.status, res.body.reason])).toEqual([
      [409, 'service-was-published'],
      [409, 'service-was-published'],
    ]);
    expect(await read(service)).toMatchObject({ state: 'unpublished', deletable: false });
  });

  it('Should start a draft from the published version and leave that as it is when discarded (R19, R23, AE11)', async () => {
    const service = await published('Day pass');
    const started = await start(service);
    expect(started.status).toBe(201);
    expect(started.body).toMatchObject({ state: 'published', open: { state: 'draft', revision: 1 } });
    expect(started.body.open.id).not.toBe(service.published?.id);
    expect(started.body.open.content).toEqual(service.published?.content);
    expect((await start(service)).body.reason).toBe('draft-exists');

    const changed = await save(started.body, 'Season pass');
    expect(changed.body).toMatchObject({
      open: { content: { name: { en: 'Season pass' }, hasChannel: [] } },
      published: service.published,
    });
    const discarded = await discard(changed.body);
    expect([discarded.status, discarded.body]).toEqual([
      200,
      { ...service, updatedAt: expect.any(String), open: null },
    ]);

    const again = await start(service);
    expect(again.body.open.content).toEqual(service.published?.content);
    expect((await events(service)).slice(1)).toEqual([
      ['draft-started', 'Day pass', ...byEditor(), started.body.open.id],
      ['draft-discarded', 'Season pass', ...byEditor(), started.body.open.id],
      ['draft-started', 'Day pass', ...byEditor(), again.body.open.id],
    ]);
  });

  it('Should start a draft on an unpublished service and keep it unpublished (R19)', async () => {
    const service = await published('Closed trail');
    await unpublishDirectly(t, service.id);
    const started = await start(service);
    expect(started.body).toMatchObject({ status: 'unpublished', state: 'draft', deletable: false });
    expect(started.body.published.id).toBe(service.published?.id);
  });

  it('Should refuse to discard the only draft of a service (R23)', async () => {
    const service = await create('Only draft');
    const res = await discard(service);
    expect([res.status, res.body.reason]).toEqual([409, 'only-draft']);
    expect((await read(service)).open).toEqual(service.open);
  });

  it('Should accept one of two saves made from the same revision (R34)', async () => {
    const service = await create('Shared');
    const saves = await Promise.all([save(service, 'First'), save(service, 'Second')]);
    expect(saves.map((res) => res.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
    const winner = saves.find((res) => res.status === 200)!;
    const loser = saves.find((res) => res.status === 409)!;
    expect([winner.body.open.revision, loser.body.reason]).toEqual([2, 'draft-changed']);
    expect((await read(service)).open?.content).toEqual(winner.body.open.content);
    // A save is not a step in the history.
    expect((await events(service)).map(([kind]) => kind)).toEqual(['created']);
  });

  it('Should refuse a save or discard of a draft that was replaced, though the revisions match (R34, KTD8)', async () => {
    const service = await published('Replaced');
    const first = (await start(service)).body;
    await discard(first);
    const second = (await start(service)).body;
    expect(second.open.revision).toBe(first.open.revision);
    const refused = [
      await save(first, 'Lost'),
      await discard(first),
      await discard(second, { ...openVersion(second), revision: 9 }),
    ];
    expect(refused.map((res) => [res.status, res.body.reason])).toEqual(refused.map(() => [409, 'draft-changed']));
    expect((await read(service)).open).toEqual(second.open);
  });

  it('Should refuse to save or discard a version in review (R18, AE4)', async () => {
    const service = await create('Submitted');
    await t.database.db
      .update(serviceVersions)
      .set({ state: 'in_review' })
      .where(eq(serviceVersions.id, openVersion(service).versionId));
    const refused = [await save(service, 'Changed'), await discard(service)];
    expect(refused.map((res) => [res.status, res.body.reason])).toEqual(refused.map(() => [409, 'service-in-review']));
    expect(await read(service)).toMatchObject({ state: 'in_review', open: { content: service.open?.content } });
  });

  it('Should refuse related services that are unknown, never published or this one, all alike (R30)', async () => {
    const service = await published('Relating');
    const draft = (await start(service)).body;
    const elsewhere = await createService(t, admin.token, housing, 'Secret plans');
    const refused = await Promise.all(
      [MISSING, elsewhere.id, service.id].map((id) =>
        send(t, 'PUT', path(service, '/draft'), editor.token, {
          ...openVersion(draft),
          content: { name: { en: 'Relating' }, relatedService: [id] },
        }),
      ),
    );
    expect(refused.map((res) => [res.status, res.body])).toEqual(
      refused.map(() => [
        400,
        {
          statusCode: 400,
          error: 'Bad Request',
          message: ['relatedService.0: Choose another service that has been published'],
        },
      ]),
    );
  });

  it("Should give a related service's published name, never its draft's (R30)", async () => {
    const related = await published('Firewood');
    const service = await create('Campfire permit');
    const saved = await saveDraft(t, editor.token, service, {
      name: { en: 'Campfire permit' },
      relatedService: [related.id],
    });
    await save((await start(related)).body, 'Unannounced');
    const named = { id: related.id, name: { en: 'Firewood' } };
    expect((await read(saved)).open?.content.relatedService).toEqual([{ ...named, available: true }]);
    await unpublishDirectly(t, related.id);
    expect((await read(saved)).open?.content.relatedService).toEqual([{ ...named, available: false }]);
  });

  it('Should read any version of the service, past ones included, and no other (R22)', async () => {
    const service = await published('Versions');
    const second = (await save((await start(service)).body, 'Versions 2')).body;
    await publishDirectly(t, second);
    const other = await create('Other');
    const answers = await Promise.all(
      [service.published?.id, second.open.id, other.open?.id, MISSING].map((id) =>
        send(t, 'GET', path(service, `/versions/${id}`), editor.token),
      ),
    );
    expect(answers.map((res) => [res.status, res.body.state, res.body.content?.name.en])).toEqual([
      [200, 'superseded', 'Versions'],
      [200, 'published', 'Versions 2'],
      [404, undefined, undefined],
      [404, undefined, undefined],
    ]);
    expect(answers[0]!.body.content).toEqual(service.published?.content);
  });

  it('Should refuse every write once the workspace is archived, before OpenFGA knows (KTD10)', async () => {
    const service = await published('Archived');
    const draft = (await start(service)).body;
    await t.database.db.update(workspaces).set({ status: 'archived' }).where(eq(workspaces.id, parks));
    try {
      const refused = [
        await send(t, 'POST', servicesPath(parks), editor.token, { name: { en: 'Late' } }),
        await save(draft, 'Late'),
        await discard(draft),
        await start(service),
        await remove(service),
      ];
      expect(refused.map((res) => [res.status, res.body.reason])).toEqual(
        refused.map(() => [403, 'workspace-archived']),
      );
    } finally {
      await t.database.db.update(workspaces).set({ status: 'active' }).where(eq(workspaces.id, parks));
    }
    expect((await read(service)).open).toEqual(draft.open);
  });
});
