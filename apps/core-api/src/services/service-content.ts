import {
  organizations,
  principals,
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
  type LocalizedText,
  type ServiceVersion,
} from '@repo/database';
import { eq, getTableColumns, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { Transaction } from '../authz/role-locks.js';
import type { Database } from '../database/database.module.js';

/** The tables whose rows hold everything they show; organizations and related services are read with their names. */
const OWN_PARTS = {
  channels: serviceVersionChannels,
  concepts: serviceVersionConcepts,
  contacts: serviceVersionContacts,
  costs: serviceVersionCosts,
  documents: serviceVersionDocuments,
  legalResources: serviceVersionLegalResources,
  outputs: serviceVersionOutputs,
  requirements: serviceVersionRequirements,
} as const;
type OwnParts = typeof OWN_PARTS;
type PartTable = OwnParts[keyof OwnParts] | typeof serviceVersionOrganizations | typeof serviceVersionRelated;

/** A part's row without the version or its place in it. */
type PartRow<T extends OwnParts[keyof OwnParts]> = Omit<T['$inferSelect'], 'versionId' | 'position'>;

/** A version's repeating sections to write, each in order. */
export type NewServiceParts = {
  [Part in keyof OwnParts]: PartRow<OwnParts[Part]>[];
} & { organizations: { organizationId: string }[]; related: { relatedServiceId: string }[] };

export interface NamedOrganization {
  organizationId: string;
  name: LocalizedText;
  homepage: string | null;
  retired: boolean;
}
/** A related service under its published name, never a draft's. */
export interface NamedService {
  relatedServiceId: string;
  name: LocalizedText;
  available: boolean;
}
export type ServiceParts = Pick<NewServiceParts, keyof OwnParts> & {
  organizations: NamedOrganization[];
  related: NamedService[];
};

/** A version as stored: its row, its repeating sections, and the current names of who started and last saved it. */
export interface StoredVersion {
  version: ServiceVersion;
  parts: ServiceParts;
  createdByName: string | null;
  editedByName: string | null;
}

/** A part's rows for the version being selected, in order, as one JSON array. */
function partRows<T>(table: PartTable, fields: Record<string, AnyColumn | SQL>, joins: SQL = sql``): SQL<T[]> {
  const pairs = Object.entries(fields).map(([key, value]) => {
    const name = sql.raw(`'${key}'`);
    return sql`${name}, ${value}`;
  });
  return sql<T[]>`(
    select coalesce(jsonb_agg(jsonb_build_object(${sql.join(pairs, sql`, `)}) order by ${table.position}), '[]'::jsonb)
    from ${table} ${joins} where ${table.versionId} = ${serviceVersions.id})`;
}

/** Every column of the part's rows but their version and place. */
function ownRows<T extends OwnParts[keyof OwnParts]>(table: T): SQL<PartRow<T>[]> {
  const columns: Record<string, AnyColumn> = getTableColumns<PartTable>(table);
  const { versionId: _versionId, position: _position, ...fields } = columns;
  return partRows(table, fields);
}

const related = alias(services, 'related');
const relatedVersion = alias(serviceVersions, 'related_version');
const creators = alias(principals, 'creators');
const editors = alias(principals, 'editors');

const PARTS = {
  channels: ownRows(OWN_PARTS.channels),
  concepts: ownRows(OWN_PARTS.concepts),
  contacts: ownRows(OWN_PARTS.contacts),
  costs: ownRows(OWN_PARTS.costs),
  documents: ownRows(OWN_PARTS.documents),
  legalResources: ownRows(OWN_PARTS.legalResources),
  outputs: ownRows(OWN_PARTS.outputs),
  requirements: ownRows(OWN_PARTS.requirements),
  organizations: partRows<NamedOrganization>(
    serviceVersionOrganizations,
    {
      organizationId: organizations.id,
      name: organizations.name,
      homepage: organizations.homepage,
      retired: sql`${organizations.retiredAt} is not null`,
    },
    sql`join ${organizations} on ${organizations.id} = ${serviceVersionOrganizations.organizationId}`,
  ),
  related: partRows<NamedService>(
    serviceVersionRelated,
    { relatedServiceId: related.id, name: relatedVersion.name, available: sql`${related.status} = 'published'` },
    sql`join ${services} ${sql.identifier('related')} on ${related.id} = ${serviceVersionRelated.relatedServiceId}
      join ${serviceVersions} ${sql.identifier('related_version')} on ${relatedVersion.id} = ${related.publishedVersionId}`,
  ),
};

/**
 * The versions matching the condition, each with all its content, in one statement: a revision always comes with the
 * content saved under it, even while someone else is saving.
 */
export function readVersions(db: Pick<Database, 'select'>, where: SQL | undefined): Promise<StoredVersion[]> {
  return db
    .select({
      version: serviceVersions,
      parts: PARTS,
      createdByName: creators.displayName,
      editedByName: editors.displayName,
    })
    .from(serviceVersions)
    .leftJoin(creators, eq(creators.id, serviceVersions.createdByPrincipalId))
    .leftJoin(editors, eq(editors.id, serviceVersions.editedByPrincipalId))
    .where(where);
}

/** Writes the sections of a version that has none yet. */
export async function insertParts(tx: Transaction, versionId: string, parts: NewServiceParts): Promise<void> {
  const rows = <T extends object>(items: readonly T[]) =>
    items.map((item, position) => ({ ...item, versionId, position }));
  const { channels, concepts, contacts, costs, documents, legalResources, outputs, requirements } = parts;
  // One at a time: a transaction has a single connection.
  if (channels.length > 0) await tx.insert(serviceVersionChannels).values(rows(channels));
  if (concepts.length > 0) await tx.insert(serviceVersionConcepts).values(rows(concepts));
  if (contacts.length > 0) await tx.insert(serviceVersionContacts).values(rows(contacts));
  if (costs.length > 0) await tx.insert(serviceVersionCosts).values(rows(costs));
  if (documents.length > 0) await tx.insert(serviceVersionDocuments).values(rows(documents));
  if (legalResources.length > 0) await tx.insert(serviceVersionLegalResources).values(rows(legalResources));
  if (outputs.length > 0) await tx.insert(serviceVersionOutputs).values(rows(outputs));
  if (requirements.length > 0) await tx.insert(serviceVersionRequirements).values(rows(requirements));
  if (parts.organizations.length > 0) {
    const named = parts.organizations.map(({ organizationId }) => ({ organizationId }));
    await tx.insert(serviceVersionOrganizations).values(rows(named));
  }
  if (parts.related.length > 0) {
    const named = parts.related.map(({ relatedServiceId }) => ({ relatedServiceId }));
    await tx.insert(serviceVersionRelated).values(rows(named));
  }
}

/** Replaces every section of the version (KTD2). */
export async function replaceParts(tx: Transaction, versionId: string, parts: NewServiceParts): Promise<void> {
  for (const table of [...Object.values(OWN_PARTS), serviceVersionOrganizations, serviceVersionRelated]) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time: a transaction has a single connection.
    await tx.delete(table).where(eq(table.versionId, versionId));
  }
  await insertParts(tx, versionId, parts);
}
