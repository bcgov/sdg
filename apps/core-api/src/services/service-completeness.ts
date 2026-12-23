import { BadRequestException } from '@nestjs/common';
import type { ServiceAnswer } from '@repo/database';
import { z } from 'zod';

import type { StoredVersion } from './service-content.js';

/** What a service needs to be published, in the order R7's table lists it. Its name is always there. */
export const REQUIRED_PROPERTIES = [
  'description',
  'hasCompetentAuthority',
  'addressee',
  'hasChannel',
  'holdsRequirement',
  'hasInputType',
  'hasCost',
] as const;
export const requiredPropertySchema = z.enum(REQUIRED_PROPERTIES);
export type RequiredProperty = (typeof REQUIRED_PROPERTIES)[number];

/** Answered, and an answer of `listed` lists something (R9). */
const answered = (answer: ServiceAnswer | null, rows: readonly unknown[]): boolean =>
  answer !== null && (answer !== 'listed' || rows.length > 0);

/** The properties still to fill in before the version can be submitted or published (R7, R8). */
export function missingProperties({ version, parts }: Pick<StoredVersion, 'version' | 'parts'>): RequiredProperty[] {
  const filled: Record<RequiredProperty, boolean> = {
    description: version.description !== null,
    hasCompetentAuthority: parts.organizations.length > 0,
    addressee: parts.concepts.some(({ property }) => property === 'addressee'),
    hasChannel: parts.channels.length > 0,
    holdsRequirement: answered(version.eligibilityAnswer, parts.requirements),
    hasInputType: answered(version.documentsAnswer, parts.documents),
    hasCost: answered(version.costAnswer, parts.costs),
  };
  return REQUIRED_PROPERTIES.filter((property) => !filled[property]);
}

/** Refuses a version that isn't complete, naming what is missing (R8, KTD11). */
export function requireComplete(stored: Pick<StoredVersion, 'version' | 'parts'>): void {
  const missing = missingProperties(stored);
  if (missing.length === 0) return;
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: 'This service is missing some of what it needs to be published',
    reason: 'service-incomplete',
    missing,
  });
}
