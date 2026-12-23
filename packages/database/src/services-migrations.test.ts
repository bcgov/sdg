import { PGlite } from '@electric-sql/pglite';
import { eq, getTableColumns, sql } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrationsFolder, migrationsSchema } from './migrations-folder.js';
import * as schema from './schema/index.js';
import {
  organizations,
  serviceEvents,
  services,
  serviceVersionChannels,
  serviceVersionConcepts,
  serviceVersionContacts,
  serviceVersionCosts,
  serviceVersionDocuments,
  serviceVersionLegalResources,
  serviceVersionOrganizations,
  serviceVersionOutputs,
  serviceVersionRelated,
  serviceVersionRequirements,
  serviceVersions,
  workspaces,
} from './schema/index.js';

const rejectionOf = (query: PromiseLike<unknown>): Promise<unknown> =>
  Promise.resolve(query).then(
    () => undefined,
    (reason: unknown) => reason,
  );

const violation = (code: string, constraint: string): object => ({ cause: { code, constraint } });
const en = (text: string): { en: string } => ({ en: text });

const PARTS: PgTable[] = [
  serviceVersionChannels,
  serviceVersionConcepts,
  serviceVersionContacts,
  serviceVersionCosts,
  serviceVersionDocuments,
  serviceVersionLegalResources,
  serviceVersionOrganizations,
  serviceVersionOutputs,
  serviceVersionRelated,
  serviceVersionRequirements,
];

describe('services migration', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  let workspaceId = '';

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder, migrationsSchema });
    const [workspace] = await db
      .insert(workspaces)
      .values({ name: 'Parks', createdByPrincipalId: crypto.randomUUID() })
      .returning();
    workspaceId = workspace?.id ?? '';
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await db.delete(serviceVersionRelated);
    await db.delete(services);
    await db.delete(serviceEvents);
  });

  async function draft(): Promise<{ serviceId: string; versionId: string }> {
    const [service] = await db.insert(services).values({ workspaceId }).returning();
    const serviceId = service?.id ?? '';
    const [version] = await db
      .insert(serviceVersions)
      .values({ serviceId, name: en('Camping pass') })
      .returning();
    return { serviceId, versionId: version?.id ?? '' };
  }

  async function publish({ serviceId, versionId }: { serviceId: string; versionId: string }): Promise<void> {
    const publishedAt = new Date();
    await db.update(serviceVersions).set({ state: 'published', publishedAt }).where(eq(serviceVersions.id, versionId));
    await db
      .update(services)
      .set({ status: 'published', publishedVersionId: versionId, firstPublishedAt: publishedAt })
      .where(eq(services.id, serviceId));
  }

  it('Should start a service unpublished and manual, with a draft at revision 1 (R13)', async () => {
    const { serviceId, versionId } = await draft();
    expect(await db.select().from(services)).toEqual([
      expect.objectContaining({ id: serviceId, sourceType: 'manual', status: 'unpublished', publishedVersionId: null }),
    ]);
    expect(await db.select().from(serviceVersions)).toEqual([
      expect.objectContaining({ id: versionId, state: 'draft', revision: 1, costAnswer: null }),
    ]);
  });

  it('Should allow one open version beside the published one, and refuse a second (R19, KTD1)', async () => {
    const service = await draft();
    const next = { serviceId: service.serviceId, name: en('Camping pass') };
    expect(await rejectionOf(db.insert(serviceVersions).values({ ...next, state: 'in_review' }))).toMatchObject(
      violation('23505', 'service_versions_open_key'),
    );
    await publish(service);
    await db.insert(serviceVersions).values(next);
    expect(await db.$count(serviceVersions)).toBe(2);
    expect(
      await rejectionOf(db.insert(serviceVersions).values({ ...next, state: 'published', publishedAt: new Date() })),
    ).toMatchObject(violation('23505', 'service_versions_published_key'));
  });

  it('Should refuse a published service with nothing published (R27)', async () => {
    const { serviceId } = await draft();
    const update = db.update(services).set({ status: 'published' }).where(eq(services.id, serviceId));
    expect(await rejectionOf(update)).toMatchObject(violation('23514', 'services_published_check'));
  });

  it('Should delete a service’s versions and all their parts, and keep its history (R22, R23)', async () => {
    const [organization] = await db.select().from(organizations).limit(1);
    const other = await draft();
    const { serviceId, versionId } = await draft();
    const at = { versionId, position: 0 };
    await db.insert(serviceVersionChannels).values({ ...at, type: 'online', accessUrl: 'https://example.gov.bc.ca' });
    await db.insert(serviceVersionConcepts).values({ ...at, property: 'addressee', code: 'everyone' });
    await db.insert(serviceVersionContacts).values({ ...at, telephone: '1-800-663-7867' });
    await db.insert(serviceVersionCosts).values({ ...at, value: 12.5 });
    await db.insert(serviceVersionDocuments).values({ ...at, type: 'passport' });
    await db.insert(serviceVersionLegalResources).values({ ...at, name: en('Park Act') });
    await db.insert(serviceVersionOrganizations).values({ ...at, organizationId: organization?.id ?? '' });
    await db.insert(serviceVersionOutputs).values({ ...at, type: 'permit', name: en('Pass') });
    await db.insert(serviceVersionRelated).values({ ...at, relatedServiceId: other.serviceId });
    await db.insert(serviceVersionRequirements).values({ ...at, type: 'age' });
    await db.insert(serviceEvents).values({
      serviceId,
      kind: 'created',
      serviceName: 'Camping pass',
      actorKind: 'principal',
      actorPrincipalId: crypto.randomUUID(),
    });
    expect(await Promise.all(PARTS.map((table) => db.$count(table)))).toEqual(PARTS.map(() => 1));
    expect(
      await rejectionOf(db.delete(organizations).where(eq(organizations.id, organization?.id ?? ''))),
    ).toMatchObject({ cause: { code: '23503' } });

    await db.delete(services).where(eq(services.id, serviceId));

    expect(await Promise.all(PARTS.map((table) => db.$count(table)))).toEqual(PARTS.map(() => 0));
    expect(await db.$count(serviceEvents)).toBe(1);
  });

  it('Should refuse deleting a workspace that holds services', async () => {
    await draft();
    expect(await rejectionOf(db.delete(workspaces))).toMatchObject(
      violation('23503', 'services_workspace_id_workspaces_id_fk'),
    );
  });

  it('Should take a document from the list or by custom name, never both or neither (R11)', async () => {
    const { versionId } = await draft();
    const both = { versionId, position: 0, type: 'passport', customName: en('Boat licence') };
    const refusals = await Promise.all(
      [both, { versionId, position: 0 }].map((values) =>
        rejectionOf(db.insert(serviceVersionDocuments).values(values)),
      ),
    );
    const refusal = violation('23514', 'service_version_documents_one_name_check');
    expect(refusals).toMatchObject([refusal, refusal]);
  });

  it('Should keep cents, and refuse a negative cost or one that says nothing (R7)', async () => {
    const { versionId } = await draft();
    const at = { versionId, position: 0 };
    expect(await rejectionOf(db.insert(serviceVersionCosts).values({ ...at, value: -1 }))).toMatchObject(
      violation('23514', 'service_version_costs_value_check'),
    );
    expect(await rejectionOf(db.insert(serviceVersionCosts).values(at))).toMatchObject(
      violation('23514', 'service_version_costs_content_check'),
    );
    await db.insert(serviceVersionCosts).values({ ...at, value: 17.35 });
    expect(await db.select().from(serviceVersionCosts)).toEqual([expect.objectContaining({ value: 17.35 })]);
  });

  it.each(['P10D', 'P42D', 'PT2H', 'P1Y'])('Should accept the processing time %s', async (processingTime) => {
    const { versionId } = await draft();
    await db.update(serviceVersions).set({ processingTime }).where(eq(serviceVersions.id, versionId));
    expect(await db.select().from(serviceVersions)).toEqual([expect.objectContaining({ processingTime })]);
  });

  it.each(['10 days', 'P0D', 'P6W', 'P1Y2M'])('Should refuse the processing time %s', async (processingTime) => {
    const { versionId } = await draft();
    const update = db.update(serviceVersions).set({ processingTime }).where(eq(serviceVersions.id, versionId));
    expect(await rejectionOf(update)).toMatchObject(violation('23514', 'service_versions_processing_time_check'));
  });

  it('Should tie a history row’s principal to its actor kind', async () => {
    const event = { serviceId: crypto.randomUUID(), kind: 'imported', serviceName: 'Pass' } as const;
    await db.insert(serviceEvents).values({ ...event, actorKind: 'bootstrap', actorName: 'ops', reason: 'SDG import' });
    expect(await rejectionOf(db.insert(serviceEvents).values({ ...event, actorKind: 'principal' }))).toMatchObject(
      violation('23514', 'service_events_actor_principal_check'),
    );
  });

  it('Should require English in every language map (R12, KTD3)', async () => {
    const { versionId } = await draft();
    for (const table of [serviceVersions, ...PARTS]) {
      const { name } = getTableConfig(table);
      const maps = Object.values(getTableColumns(table)).filter((column) => column.columnType === 'PgJsonb');
      const checks = getTableConfig(table).checks.map((check) => check.name);
      const constrained = checks.filter((check) => /_(name|description|opening_hours|purpose)_check$/.test(check));
      expect(constrained.filter((check) => check !== `${name}_one_name_check`)).toHaveLength(maps.length);
    }
    const update = db.execute(
      sql`update core.service_versions set description = '{"fr": "Laissez-passer"}' where id = ${versionId}`,
    );
    expect(await rejectionOf(update)).toMatchObject(violation('23514', 'service_versions_description_check'));
  });
});
