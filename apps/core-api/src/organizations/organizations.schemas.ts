import { z } from 'zod';

import { codedSchema, currentCode, knownCode } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import { enteredText } from '../common/entered-text.js';
import { httpsUrl } from '../common/https-url.js';
import { idSchema } from '../common/id-schema.js';
import { numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';
import { DESCRIPTION_MAX, localizedText, localizedTextSchema, NAME_MAX, TEXT_MAX } from '../common/localized-text.js';

export { idParam as organizationIdParam } from '../common/id-schema.js';

const ALTERNATIVE_NAMES_MAX = 15;

const nameSchema = localizedText(NAME_MAX);

const contactPointSchema = z.object({
  telephone: enteredText().trim().min(1).max(TEXT_MAX).nullable().optional(),
  email: z.string().trim().max(TEXT_MAX).pipe(z.email()).nullable().optional(),
  contactPage: httpsUrl.nullable().optional(),
});

/** An organization's editable fields under CPOV's names (KTD7), with `code` checking the listed ones. */
const editableFields = (code: typeof knownCode) => ({
  prefLabel: nameSchema,
  spatial: code(CODE_LISTS.regions),
  altLabel: z.array(nameSchema).max(ALTERNATIVE_NAMES_MAX).optional(),
  classification: code(CODE_LISTS.organizationTypes).nullable().optional(),
  subOrganizationOf: idSchema.nullable().optional(),
  description: localizedText(DESCRIPTION_MAX).nullable().optional(),
  homepage: httpsUrl.nullable().optional(),
  contactPoint: contactPointSchema.nullable().optional(),
});

/** POST /api/v1/console/organizations: a name and region, and anything else known about it (R4). */
export const createOrganizationBodySchema = z.object(editableFields(currentCode));
export type CreateOrganizationBody = z.output<typeof createOrganizationBodySchema>;

/**
 * PATCH /api/v1/console/organizations/:organizationId: only the fields to change, inside `contactPoint` too; null
 * clears one. A retired code passes here, because the service allows it when it is the one already saved.
 */
export const editOrganizationBodySchema = z
  .object(editableFields(knownCode))
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Send at least one field to change',
  });
export type EditOrganizationBody = z.output<typeof editOrganizationBodySchema>;

/**
 * GET /api/v1/console/organizations: search by name or other name, filter by type, sort by name (default) or type.
 * Retired organizations are left out unless asked for (R5). The organization id breaks ties.
 */
export const organizationListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', classification: 'asc' },
  defaultSort: 'name',
  filters: {
    retired: z.enum(['false', 'true', 'all']).default('false'),
    classification: knownCode(CODE_LISTS.organizationTypes).optional(),
  },
});
export type OrganizationListQuery = z.output<typeof organizationListQuerySchema>;

/** An organization under the names of CPOV's PublicOrganisation, with SDG's additions under `sdg` (R1, R2, KTD7). */
export const organizationSchema = z.object({
  id: z.uuid(),
  prefLabel: localizedTextSchema,
  spatial: codedSchema,
  altLabel: z.array(localizedTextSchema),
  classification: codedSchema.nullable(),
  subOrganizationOf: z.object({ id: z.uuid(), prefLabel: localizedTextSchema }).nullable(),
  description: localizedTextSchema.nullable(),
  homepage: z.string().nullable(),
  contactPoint: z.object({
    telephone: z.string().nullable(),
    email: z.string().nullable(),
    contactPage: z.string().nullable(),
  }),
  sdg: z.object({
    registryId: z.string().nullable(),
    retiredAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
});
export type OrganizationView = z.infer<typeof organizationSchema>;

export const organizationPageSchema = numberedPageSchema(organizationSchema);
export type OrganizationPage = z.infer<typeof organizationPageSchema>;
