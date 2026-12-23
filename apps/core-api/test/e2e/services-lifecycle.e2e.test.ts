import { serviceEvents, workspaces } from '@repo/database';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ServiceContentInput } from '../../src/services/service-content.schemas.js';
import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createOrganization,
  createService,
  fullContent,
  openVersion,
  saveDraft,
  servicesPath,
  takeStep,
} from '../../src/testing/services.js';
import { createWorkspace, grantMember, setSelfService, signInStaff } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const STEPS = ['submit', 'withdraw', 'return', 'publish'] as const;
const path = (service: ConsoleService, rest = '') => servicesPath(service.workspaceId, `/${service.id}${rest}`);

/** Submit, withdraw, return, publish, unpublish and republish (R8, R9, R16 to R20). */
describe('Service lifecycle', () => {
  let t: TestApp;
  let admin: SignedIn;
  let editor: SignedIn;
  let viewer: SignedIn;
  let parks: string;
  let office: string;

  beforeAll(async () => {
    t = await createTestApp();
    await setSelfService(t, true);
    const platform = await t.signInConsoleAdmin({ sub: 'lifecycle-platform' });
    admin = await signInStaff(t, 'lifecycle-admin', 'Alex Admin');
    editor = await signInStaff(t, 'lifecycle-editor', 'Priya Editor');
    viewer = await signInStaff(t, 'lifecycle-viewer', 'Vic Viewer');
    parks = await createWorkspace(t, platform.token, 'Parks', admin.principalId);
    await grantMember(t, parks, editor.principalId, 'workspace-editor');
    await grantMember(t, parks, viewer.principalId, 'workspace-viewer');
    office = await createOrganization(t, 'Parks office');
  });

  afterAll(() => t.close());

  const read = async (service: ConsoleService, as = editor): Promise<ConsoleService> => {
    const res = await send(t, 'GET', path(service), as.token);
    expect(res.status).toBe(200);
    return res.body;
  };
  /** A draft by the editor that holds every section, unless `content` changes some. */
  const draft = async (name: string, content: Partial<ServiceContentInput> = {}) =>
    saveDraft(t, editor.token, await createService(t, editor.token, parks, name), {
      ...fullContent(office),
      name: { en: name },
      ...content,
    });
  const step = (service: ConsoleService, name: string, as: SignedIn, extra: object = {}) =>
    send(t, 'POST', path(service, `/${name}`), as.token, { ...openVersion(service), comment: 'Look again', ...extra });
  const save = (service: ConsoleService, content: ServiceContentInput) =>
    send(t, 'PUT', path(service, '/draft'), editor.token, { ...openVersion(service), content });
  const events = async ({ id }: ConsoleService) => {
    const rows = await t.database.db
      .select()
      .from(serviceEvents)
      .where(eq(serviceEvents.serviceId, id))
      .orderBy(asc(serviceEvents.id));
    return rows.map(({ kind, actorName, versionId, authorPrincipalId, authorName, reason }) => ({
      kind,
      actorName,
      versionId,
      author: authorPrincipalId && [authorPrincipalId, authorName],
      reason,
    }));
  };

  it('Should refuse to submit or publish a service with nothing but a name, naming what is missing (R8)', async () => {
    const service = await createService(t, editor.token, parks, 'Bare');
    const refused = [await step(service, 'submit', editor), await step(service, 'publish', admin)];
    const missing = [
      'description',
      'hasCompetentAuthority',
      'addressee',
      'hasChannel',
      'holdsRequirement',
      'hasInputType',
      'hasCost',
    ];
    expect(refused.map((res) => [res.status, res.body.reason, res.body.missing])).toEqual([
      [400, 'service-incomplete', missing],
      [400, 'service-incomplete', missing],
    ]);
    expect(await read(service)).toEqual(service);
    expect((await events(service)).map(({ kind }) => kind)).toEqual(['created']);
  });

  it('Should publish a service without a cost only once its answer is "no cost" (R8, R9, AE1)', async () => {
    const answers = { holdsRequirement: 'listed', hasInputType: 'listed' } as const;
    const service = await draft('Free entry', { hasCost: [], sdg: { answers } });
    const refused = await step(service, 'publish', admin);
    expect([refused.status, refused.body.missing]).toEqual([400, ['hasCost']]);

    const content = { ...fullContent(office), hasCost: [], sdg: { answers: { ...answers, hasCost: 'none' as const } } };
    const saved = await saveDraft(t, editor.token, service, content);
    const published = await takeStep(t, admin.token, saved, 'publish');
    expect(published).toMatchObject({ status: 'published', published: { content: { hasCost: [] } } });
    expect(published.published?.content.sdg.answers.hasCost).toBe('none');
  });

  it.each([
    ['depends', 200, undefined],
    ['listed', 400, ['holdsRequirement', 'hasInputType', 'hasCost']],
  ] as const)(
    'Should answer publishing with nothing listed and all three answers "%s" with %i (R9, AE12)',
    async (answer, status, missing) => {
      const service = await draft(`Answers ${answer}`, {
        holdsRequirement: [],
        hasInputType: [],
        hasCost: [],
        sdg: { answers: { holdsRequirement: answer, hasInputType: answer, hasCost: answer } },
      });
      const res = await step(service, 'publish', admin);
      expect([res.status, res.body.missing]).toEqual([status, missing]);
    },
  );

  it('Should take a service through review and record each step with its author (R16, R18, R22)', async () => {
    const service = await draft('Reviewed');
    const versionId = service.open!.id;
    const submitted = await takeStep(t, editor.token, service, 'submit');
    expect(submitted).toMatchObject({ state: 'in_review', open: { id: versionId, state: 'in_review' } });
    const published = await takeStep(t, admin.token, submitted, 'publish');
    expect(published).toMatchObject({
      status: 'published',
      state: 'published',
      deletable: false,
      open: null,
      published: { id: versionId, state: 'published', content: service.open?.content },
    });
    expect(published.published?.publishedAt).toBe(published.firstPublishedAt);
    const none = { author: null, reason: null, versionId };
    expect((await events(service)).slice(1)).toEqual([
      { ...none, kind: 'submitted', actorName: 'Priya Editor' },
      { ...none, kind: 'published', actorName: 'Alex Admin', author: [editor.principalId, 'Priya Editor'] },
    ]);
  });

  it('Should let an admin publish their own draft and record them as both author and publisher (R17, AE2)', async () => {
    const service = await saveDraft(
      t,
      admin.token,
      await createService(t, admin.token, parks, 'Own work'),
      fullContent(office),
    );
    await takeStep(t, admin.token, service, 'publish');
    expect((await events(service)).at(-1)).toMatchObject({
      kind: 'published',
      actorName: 'Alex Admin',
      author: [admin.principalId, 'Alex Admin'],
    });
  });

  it('Should refuse to save a submitted draft until it is withdrawn (R18, AE4)', async () => {
    const submitted = await takeStep(t, editor.token, await draft('Withdrawn'), 'submit');
    expect((await save(submitted, fullContent(office))).body.reason).toBe('service-in-review');
    const withdrawn = await takeStep(t, editor.token, submitted, 'withdraw');
    expect(withdrawn).toMatchObject({ state: 'draft', open: { state: 'draft', returnComment: null } });
    expect((await save(withdrawn, fullContent(office))).status).toBe(200);
    expect((await events(submitted)).map(({ kind }) => kind)).toEqual(['created', 'submitted', 'withdrawn']);
  });

  it('Should return a service with a comment that members read until it is submitted again (R16)', async () => {
    const submitted = await takeStep(t, editor.token, await draft('Returned'), 'submit');
    const refused = await Promise.all(
      [undefined, '  ', 'x'.repeat(1001), 'a\0b'].map((comment) => step(submitted, 'return', admin, { comment })),
    );
    expect(refused.map((res) => res.status)).toEqual([400, 400, 400, 400]);

    const returned = await takeStep(t, admin.token, submitted, 'return', { comment: ' Say who qualifies. ' });
    expect(returned).toMatchObject({ state: 'returned', open: { state: 'draft' } });
    expect((await read(returned, viewer)).open?.returnComment).toBe('Say who qualifies.');
    const saved = await saveDraft(t, editor.token, returned, fullContent(office));
    expect(saved.open?.returnComment).toBe('Say who qualifies.');

    const again = await takeStep(t, editor.token, saved, 'submit');
    expect(again).toMatchObject({ state: 'in_review', open: { returnComment: null } });
    expect((await events(submitted)).slice(2).map(({ kind, reason }) => [kind, reason])).toEqual([
      ['returned', 'Say who qualifies.'],
      ['submitted', null],
    ]);
  });

  it('Should refuse an editor who publishes, returns or unpublishes, and a viewer who submits (R16, R17, R24)', async () => {
    const submitted = await takeStep(t, editor.token, await draft('Not yours'), 'submit');
    const refused = [
      await step(submitted, 'publish', editor),
      await step(submitted, 'return', editor),
      await step(submitted, 'unpublish', editor),
      await step(submitted, 'withdraw', viewer),
    ];
    expect(refused.map((res) => [res.status, res.body.reason])).toEqual(
      refused.map(() => [403, 'workspace-role-insufficient']),
    );
    expect(await read(submitted)).toEqual(submitted);
  });

  it('Should refuse every step on a stale revision or a replaced draft (R34, KTD8)', async () => {
    const published = await takeStep(t, admin.token, await draft('Stale'), 'publish');
    const start = async (): Promise<ConsoleService> =>
      (await send(t, 'POST', path(published, '/draft'), editor.token)).body;
    const replaced = await start();
    const { versionId, revision } = openVersion(replaced);
    await send(t, 'DELETE', path(replaced, `/draft?versionId=${versionId}&revision=${revision}`), editor.token);
    const current = await start();
    expect(openVersion(current).revision).toBe(revision);

    const refused = await Promise.all(
      STEPS.flatMap((name) => [step(replaced, name, admin), step(current, name, admin, { revision: revision + 1 })]),
    );
    expect(refused.map((res) => [res.status, res.body.reason])).toEqual(refused.map(() => [409, 'draft-changed']));
    expect(await read(published)).toEqual(current);
  });

  it('Should refuse to submit what is in review, and to withdraw or return what is not (R18)', async () => {
    const written = await draft('Wrong state');
    const early = [await step(written, 'withdraw', editor), await step(written, 'return', admin)];
    expect(early.map((res) => [res.status, res.body.reason])).toEqual(early.map(() => [409, 'service-not-in-review']));
    const submitted = await takeStep(t, editor.token, written, 'submit');
    const twice = await step(submitted, 'submit', editor);
    expect([twice.status, twice.body.reason]).toEqual([409, 'service-in-review']);
  });

  it('Should replace the published version and keep the first publishing date (R19)', async () => {
    const first = await takeStep(t, admin.token, await draft('Edition 1'), 'publish');
    const started = (await send(t, 'POST', path(first, '/draft'), editor.token)).body;
    const edited = await saveDraft(t, editor.token, started, { ...fullContent(office), name: { en: 'Edition 2' } });
    const returned = await takeStep(t, admin.token, await takeStep(t, editor.token, edited, 'submit'), 'return', {
      comment: 'Nearly',
    });
    expect((await read(first)).published).toEqual(first.published);

    const second = await takeStep(t, admin.token, returned, 'publish');
    expect(second).toMatchObject({
      firstPublishedAt: first.firstPublishedAt,
      open: null,
      published: { id: edited.open?.id, returnComment: null, content: { name: { en: 'Edition 2' } } },
    });
    const past = await send(t, 'GET', path(first, `/versions/${first.published?.id}`), viewer.token);
    expect(past.body).toMatchObject({
      state: 'superseded',
      publishedAt: first.published?.publishedAt,
      content: first.published?.content,
    });
  });

  it('Should unpublish and republish the same version, leave an open draft alone, and record each once (R20)', async () => {
    const live = await takeStep(t, admin.token, await draft('Seasonal'), 'publish');
    const started: ConsoleService = (await send(t, 'POST', path(live, '/draft'), editor.token)).body;
    const post = (name: string) => send(t, 'POST', path(live, `/${name}`), admin.token);

    const off = await post('unpublish');
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ status: 'unpublished', published: live.published, open: started.open });
    expect((await post('unpublish')).body).toEqual(off.body);
    const on = await post('republish');
    expect(on.body).toMatchObject({ status: 'published', published: live.published, open: started.open });
    expect((await post('republish')).body).toEqual(on.body);
    expect((await events(live)).slice(3).map(({ kind, versionId }) => [kind, versionId])).toEqual([
      ['unpublished', live.published?.id],
      ['republished', live.published?.id],
    ]);
  });

  it('Should refuse to republish a service that was never published', async () => {
    const service = await draft('Never live');
    const res = await send(t, 'POST', path(service, '/republish'), admin.token);
    expect([res.status, res.body.reason]).toEqual([409, 'not-publishable']);
    expect(await read(service)).toEqual(service);
  });

  it('Should refuse every step once the workspace is archived, before OpenFGA knows (KTD10)', async () => {
    const submitted = await takeStep(t, editor.token, await draft('Late'), 'submit');
    await t.database.db.update(workspaces).set({ status: 'archived' }).where(eq(workspaces.id, parks));
    try {
      const refused = await Promise.all(
        [...STEPS, 'unpublish', 'republish'].map((name) => step(submitted, name, admin)),
      );
      expect(refused.map((res) => [res.status, res.body.reason])).toEqual(
        refused.map(() => [403, 'workspace-archived']),
      );
    } finally {
      await t.database.db.update(workspaces).set({ status: 'active' }).where(eq(workspaces.id, parks));
    }
    expect(await read(submitted)).toEqual(submitted);
  });
});
