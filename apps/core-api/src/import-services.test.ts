import { organizations, serviceEvents, services, serviceVersions, workspaces } from '@repo/database';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { runImportServices, USAGE } from './commands/import-services.command.js';
import { IMPORTED_SERVICES } from './commands/imported-services/index.js';
import { missingProperties } from './services/service-completeness.js';
import { readVersions } from './services/service-content.js';
import { ServiceDraftsService } from './services/service-drafts.service.js';
import { createTestDatabase, type TestDatabase } from './testing/database.js';

const PLATFORM = '0b0e6a6e-0000-4000-8000-0000000000a1';
const ARCHIVED = '0b0e6a6e-0000-4000-8000-0000000000a2';
const UNKNOWN = '0b0e6a6e-0000-4000-8000-0000000000a3';
const ADA = { principalId: '0b0e6a6e-0000-4000-8000-00000000000a', name: 'Ada Admin' };

const CHANGE_ADDRESS = 'b8c4e1f0-7a2d-4e9b-8c3f-5a1d9e2b4c6f';
const WILD = '28f22026-1b41-4aac-a348-ef8a98467e1a';

const BY = ['--operator', 'jdoe', '--reason', 'hand over the fixed list'];

describe('import-services', () => {
  let database: TestDatabase;
  let out: string[];
  let err: string[];

  const run = (...argv: string[]) =>
    runImportServices(argv, {
      db: database.db,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });
  const events = () => database.db.select().from(serviceEvents).orderBy(asc(serviceEvents.id));
  const versionOf = async (serviceId: string) => {
    const [stored] = await readVersions(database.db, eq(serviceVersions.serviceId, serviceId));
    if (!stored) throw new Error(`No version of ${serviceId}`);
    return stored;
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(workspaces).values([
      { id: PLATFORM, name: 'Platform team', createdByPrincipalId: ADA.principalId },
      { id: ARCHIVED, name: 'Old team', status: 'archived', createdByPrincipalId: ADA.principalId },
    ]);
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    await database.db.delete(services);
    await database.db.delete(serviceEvents);
    out = [];
    err = [];
  });

  it('Should create 29 unpublished services with their original ids, each with one draft nobody wrote (R31)', async () => {
    expect(await run('--workspace', PLATFORM, ...BY)).toBe(0);

    const [stored, versions] = await Promise.all([
      database.db.select().from(services),
      database.db.select().from(serviceVersions),
    ]);
    expect(stored).toHaveLength(29);
    expect(new Set(stored.map(({ id }) => id))).toEqual(new Set(IMPORTED_SERVICES.map(({ id }) => id)));
    expect(new Set(stored.map((row) => `${row.workspaceId} ${row.sourceType} ${row.status}`))).toEqual(
      new Set([`${PLATFORM} manual unpublished`]),
    );
    expect(versions).toHaveLength(29);
    expect(
      versions.every((row) => row.state === 'draft' && !row.createdByPrincipalId && !row.editedByPrincipalId),
    ).toBe(true);
    expect(out).toContain(`created\t${WILD}\tWILD`);
    expect(out.at(-1)).toBe('Created 29 drafts, skipped 0.');
    expect(err).toEqual([]);
  });

  it('Should fill each draft in from its imported content (R7, R31)', async () => {
    await run('--workspace', PLATFORM, ...BY);

    const { version, parts } = await versionOf(CHANGE_ADDRESS);
    expect(version.name).toEqual({ en: 'Change your address' });
    expect(version.eligibilityAnswer).toBe('listed');
    expect(version.costAnswer).toBe('none');
    expect(parts.channels[0]).toMatchObject({ type: 'online', accessUrl: 'https://addresschange.gov.bc.ca/' });
    expect(parts.concepts).toContainEqual(expect.objectContaining({ property: 'isGroupedBy', code: 'moving' }));
    const [organization] = parts.organizations;
    expect(
      await database.db.select().from(organizations).where(eq(organizations.id, organization!.organizationId)),
    ).toMatchObject([{ name: { en: "Ministry of Citizens' Services" } }]);
  });

  it('Should leave blank only the answers the sources didn’t give, for staff to fill in (R8, R31)', async () => {
    await run('--workspace', PLATFORM, ...BY);

    const drafts = await readVersions(database.db, eq(serviceVersions.state, 'draft'));
    const unfinished = drafts.flatMap((draft) => {
      const missing = missingProperties(draft);
      return missing.length > 0 ? [[draft.version.name.en, missing]] : [];
    });
    expect(Object.fromEntries(unfinished)).toEqual({
      'Canada Revenue Agency - CRA Account': ['hasCost'],
      'Digital Building Permit': ['hasCost'],
      'Evacuee Registration and Assistance': ['hasCost'],
      'Ministry of Education Student Access': ['hasCost'],
      'My Service Canada Account': ['hasCost'],
      'Natural Resources Permit Connect Service': ['hasCost'],
      'ServiceBC - Book an Appointment': ['holdsRequirement', 'hasCost'],
      WorkSafeBC: ['hasCost'],
    });
  });

  it('Should give every service a main link, first among its ways to access it', () => {
    for (const { content } of IMPORTED_SERVICES) {
      expect(content.hasChannel?.[0]).toMatchObject({
        type: 'online',
        sdg: { accessURL: expect.stringMatching(/^https:/) },
      });
    }
  });

  it('Should record who imported each service and why (R22, KTD6)', async () => {
    await run('--workspace', PLATFORM, ...BY);

    const [recorded, { version }] = await Promise.all([events(), versionOf(WILD)]);
    expect(recorded).toHaveLength(29);
    expect(recorded.find(({ serviceId }) => serviceId === WILD)).toMatchObject({
      kind: 'imported',
      versionId: version.id,
      serviceName: 'WILD',
      actorKind: 'bootstrap',
      actorPrincipalId: null,
      actorName: 'jdoe',
      reason: 'hand over the fixed list',
    });
  });

  it('Should publish the complete services with --publish, and leave the rest as drafts (R8)', async () => {
    expect(await run('--workspace', PLATFORM, ...BY, '--publish')).toBe(0);

    const [versions, stored] = await Promise.all([
      readVersions(database.db, undefined),
      database.db.select().from(services),
    ]);
    const published = versions.filter(({ version }) => version.state === 'published');
    const drafts = versions.filter(({ version }) => version.state === 'draft');
    expect([published.length, drafts.length]).toEqual([21, 8]);
    expect(published.every((version) => missingProperties(version).length === 0)).toBe(true);
    expect(drafts.every((version) => missingProperties(version).length > 0)).toBe(true);
    const { version } = await versionOf(WILD);
    expect(stored.find(({ id }) => id === WILD)).toMatchObject({
      status: 'published',
      publishedVersionId: version.id,
      firstPublishedAt: version.publishedAt,
    });
    const history = (await events()).filter(({ serviceId }) => serviceId === WILD);
    expect(history.map(({ kind, actorKind, actorName }) => [kind, actorKind, actorName])).toEqual([
      ['imported', 'bootstrap', 'jdoe'],
      ['published', 'bootstrap', 'jdoe'],
    ]);
    expect(out).toContain(`published\t${WILD}\tWILD`);
    expect(out.at(-1)).toBe('Created 8 drafts, published 21, skipped 0.');
  });

  it('Should not publish drafts an earlier run created', async () => {
    await run('--workspace', PLATFORM, ...BY);

    expect(await run('--workspace', PLATFORM, ...BY, '--publish')).toBe(0);
    expect(out.at(-1)).toBe('Created 0 drafts, published 0, skipped 29.');
    expect(await database.db.$count(services, eq(services.status, 'published'))).toBe(0);
  });

  it('Should create nothing on a second run, and say so (KTD15)', async () => {
    await run('--workspace', PLATFORM, ...BY);
    out = [];

    expect(await run('--workspace', PLATFORM, ...BY)).toBe(0);
    expect(out).toContain(`skipped\t${WILD}\tWILD`);
    expect(out.at(-1)).toBe('Created 0 drafts, skipped 29.');
    expect(await events()).toHaveLength(29);
    expect(await database.db.$count(serviceVersions)).toBe(29);
  });

  it('Should not bring back a deleted draft (KTD15)', async () => {
    await run('--workspace', PLATFORM, ...BY);
    const drafts = new ServiceDraftsService(database.db);
    const { id: versionId, revision } = (await drafts.detail(PLATFORM, WILD)).open!;
    await drafts.delete(PLATFORM, WILD, { versionId, revision }, ADA);
    out = [];

    expect(await run('--workspace', PLATFORM, ...BY)).toBe(0);
    expect(out.at(-1)).toBe('Created 0 drafts, skipped 29.');
    expect(await database.db.select().from(services).where(eq(services.id, WILD))).toEqual([]);
  });

  it('Should skip an id whose service has no history, and import the rest (KTD15)', async () => {
    await database.db.insert(services).values({ id: WILD, workspaceId: ARCHIVED });

    expect(await run('--workspace', PLATFORM, ...BY)).toBe(0);
    expect(out).toContain(`skipped\t${WILD}\tWILD`);
    expect(out.at(-1)).toBe('Created 28 drafts, skipped 1.');
    expect(await database.db.select().from(services).where(eq(services.id, WILD))).toMatchObject([
      { workspaceId: ARCHIVED },
    ]);
  });

  it('Should create nothing at all when one service can’t be written', async () => {
    await database.db.execute(
      sql`alter table core.service_events add constraint refuse_wild check (service_name <> 'WILD')`,
    );
    try {
      await expect(run('--workspace', PLATFORM, ...BY)).rejects.toThrow('Failed query');
    } finally {
      await database.db.execute(sql`alter table core.service_events drop constraint refuse_wild`);
    }
    expect(await database.db.$count(services)).toBe(0);
    expect(await events()).toEqual([]);
    expect(out).toEqual([]);
  });

  it.each([
    ['unknown', UNKNOWN, 'import-services: No such workspace. Nothing imported.'],
    ['archived', ARCHIVED, 'import-services: This workspace is archived. Nothing imported.'],
  ])('Should exit 1 and create nothing for an %s workspace', async (_case, workspace, message) => {
    expect(await run('--workspace', workspace, ...BY)).toBe(1);
    expect(err).toEqual([message]);
    expect(await database.db.$count(services)).toBe(0);
    expect(await events()).toEqual([]);
  });

  it.each([
    ['--workspace is missing', BY, 'Missing --workspace'],
    ['--workspace is not an id', ['--workspace', 'platform', ...BY], '--workspace must be a workspace id'],
    ['--operator is missing', ['--workspace', PLATFORM, '--reason', 'r'], 'Missing --operator'],
    ['--reason is blank', ['--workspace', PLATFORM, '--operator', 'jdoe', '--reason', '  '], 'Missing --reason'],
    ['a flag is unknown', ['--workspace', PLATFORM, ...BY, '--force'], "Unknown option '--force'"],
  ])('Should exit 2 with the usage and create nothing when %s', async (_case, argv, problem) => {
    expect(await run(...argv)).toBe(2);
    expect(err.join('\n')).toContain(`import-services: ${problem}`);
    expect(err.join('\n')).toContain('Usage:');
    expect(out).toEqual([]);
    expect(await database.db.$count(services)).toBe(0);
  });

  it('Should print the usage to stdout and exit 0 for --help', async () => {
    expect(await run('--help')).toBe(0);
    expect(out).toEqual([USAGE]);
    expect(err).toEqual([]);
  });
});
