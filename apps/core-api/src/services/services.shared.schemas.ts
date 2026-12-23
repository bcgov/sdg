import { z } from 'zod';

import { numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';
import { localizedTextSchema } from '../common/localized-text.js';
import { serviceContentSchema } from './service-content.schemas.js';

export { idParam as serviceIdParam } from '../common/id-schema.js';

/** GET shared/services: search names and descriptions, sorted by name. The service id breaks ties. */
export const publicServiceQuerySchema = numberedQuerySchema({
  sort: { name: 'asc' },
  defaultSort: 'name',
  filters: {},
});
export type PublicServiceQuery = z.output<typeof publicServiceQuerySchema>;

export const publicServicePageSchema = numberedPageSchema(
  z.object({
    id: z.uuid(),
    name: localizedTextSchema,
    description: localizedTextSchema.nullable(),
    sdg: z.object({ accessURL: z.string().nullable() }),
  }),
);
export type PublicServicePage = z.infer<typeof publicServicePageSchema>;

/**
 * GET shared/services/:serviceId: a published version's content for residents. Whether an organization is retired and
 * whether a related service is available are for staff, so neither is sent (R30).
 */
export const serviceGuideSchema = serviceContentSchema.extend({
  id: z.uuid(),
  hasCompetentAuthority: z.array(serviceContentSchema.shape.hasCompetentAuthority.element.omit({ retired: true })),
  relatedService: z.array(serviceContentSchema.shape.relatedService.element.omit({ available: true })),
});
export type ServiceGuide = z.infer<typeof serviceGuideSchema>;
