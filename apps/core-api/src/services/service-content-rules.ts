import { BadRequestException } from '@nestjs/common';
import { organizations, services } from '@repo/database';
import { and, inArray, isNotNull } from 'drizzle-orm';

import type { Transaction } from '../authz/role-locks.js';
import { isRetired, NOT_IN_LIST, type CodeList } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import { CONCEPT_LISTS } from './public-service.mapper.js';
import type { StoredVersion } from './service-content.js';
import type { ServiceContentBody } from './service-content.schemas.js';

const UNKNOWN_ORGANIZATION = 'There is no such organization';
const RETIRED_ORGANIZATION = 'This organization is retired, so it can’t be added';
/** One message for a service that doesn't exist, was never published, or is this one, so none can be told apart (R30). */
const UNKNOWN_SERVICE = 'Choose another service that has been published';

/** Adds the retired codes the saved content lacks, by the path a request gives them. */
function newlyRetired(
  list: CodeList,
  requested: readonly (string | null)[],
  saved: readonly (string | null)[],
  path: (index: number) => string,
): string[] {
  return requested.flatMap((code, index) =>
    code !== null && isRetired(list, code) && !saved.includes(code) ? [`${path(index)}: ${NOT_IN_LIST}`] : [],
  );
}

const types = (rows: readonly { type: string | null }[]) => rows.map(({ type }) => type);

/** A code retired since it was saved can stay, but can't be chosen anew (KTD4). */
function retiredCodes(content: ServiceContentBody, saved: StoredVersion['parts']) {
  const typed = (
    section: 'hasChannel' | 'holdsRequirement' | 'hasInputType' | 'produces',
    list: CodeList,
    rows: readonly { type: string | null }[],
  ) => newlyRetired(list, types(content[section]), types(rows), (index) => `${section}.${index}.type`);
  const concepts = (['addressee', 'spatial', 'isGroupedBy'] as const).flatMap((property) =>
    newlyRetired(
      CONCEPT_LISTS[property],
      content[property],
      saved.concepts.filter((row) => row.property === property).map((row) => row.code),
      (index) => `${property}.${index}`,
    ),
  );
  return [
    ...concepts,
    ...typed('hasChannel', CODE_LISTS.accessTypes, saved.channels),
    ...typed('holdsRequirement', CODE_LISTS.eligibilityTypes, saved.requirements),
    ...typed('hasInputType', CODE_LISTS.documentTypes, saved.documents),
    ...typed('produces', CODE_LISTS.resultTypes, saved.outputs),
  ];
}

/** Organizations that don't exist, or are retired and not already on the draft (R5). */
async function refusedOrganizations(tx: Transaction, ids: string[], saved: StoredVersion['parts']): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ id: organizations.id, retiredAt: organizations.retiredAt })
    .from(organizations)
    .where(inArray(organizations.id, ids));
  const found = new Map(rows.map(({ id, retiredAt }) => [id, retiredAt]));
  const kept = new Set(saved.organizations.map(({ organizationId }) => organizationId));
  return ids.flatMap((id, index) => {
    const retiredAt = found.get(id);
    if (retiredAt === undefined) return [`hasCompetentAuthority.${index}: ${UNKNOWN_ORGANIZATION}`];
    return retiredAt === null || kept.has(id) ? [] : [`hasCompetentAuthority.${index}: ${RETIRED_ORGANIZATION}`];
  });
}

/** Related services that were never published, whether or not they exist, and the service itself. */
async function refusedRelated(tx: Transaction, ids: string[], serviceId: string): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select({ id: services.id })
    .from(services)
    .where(and(inArray(services.id, ids), isNotNull(services.firstPublishedAt)));
  const published = new Set(rows.map(({ id }) => id));
  return ids.flatMap((id, index) =>
    published.has(id) && id !== serviceId ? [] : [`relatedService.${index}: ${UNKNOWN_SERVICE}`],
  );
}

/**
 * Refuses content that names something that can't be chosen, given what the draft already holds. The 400 lists every
 * problem by its path, as the request's own validation does.
 */
export async function checkReferences(
  tx: Transaction,
  { version, parts }: StoredVersion,
  content: ServiceContentBody,
): Promise<void> {
  const organizationProblems = await refusedOrganizations(tx, content.hasCompetentAuthority, parts);
  const relatedProblems = await refusedRelated(tx, content.relatedService, version.serviceId);
  const problems = [...organizationProblems, ...retiredCodes(content, parts), ...relatedProblems];
  if (problems.length > 0) throw new BadRequestException(problems);
}
