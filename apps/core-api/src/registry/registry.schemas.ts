import { SERVICE_CLIENT_ACTIONS } from '@repo/database';
import { z } from 'zod';

import { enteredText } from '../common/entered-text.js';
import { cursorPageSchema, cursorQuerySchema } from '../common/list-query.js';

/** A Keycloak client id as the registry accepts it: the characters Keycloak client ids use, no slashes or spaces. */
export const clientIdSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9._-]+$/, 'Must be a Keycloak client id');

/** POST /api/v1/console/service-clients */
export const addServiceClientSchema = z.object({
  clientId: clientIdSchema,
  displayName: enteredText().trim().min(1).max(200),
});
export type AddServiceClient = z.infer<typeof addServiceClientSchema>;

/** A registry entry, as the console routes and GET /api/v1/gateway/me return it. */
export const serviceClientSchema = z.object({
  clientId: z.string(),
  displayName: z.string(),
  enabled: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ServiceClientView = z.infer<typeof serviceClientSchema>;

export const serviceClientListSchema = z.array(serviceClientSchema);

/** One registry change. `actor.name` is the administrator's display name when they made it. */
export const serviceClientEventSchema = z.object({
  id: z.int().positive(),
  clientId: z.string(),
  action: z.enum(SERVICE_CLIENT_ACTIONS),
  actor: z.object({ principalId: z.uuid(), name: z.string() }),
  createdAt: z.iso.datetime(),
});
export type ServiceClientEventView = z.infer<typeof serviceClientEventSchema>;

/**
 * GET /api/v1/console/service-clients/history?clientId=&limit=&before=&after= : a cursor list, optionally for one client
 * id, which needn't be registered any more.
 */
export const historyQuerySchema = cursorQuerySchema({ clientId: clientIdSchema.optional() });
export type HistoryQuery = z.output<typeof historyQuerySchema>;

export const historyPageSchema = cursorPageSchema(serviceClientEventSchema);
export type HistoryPage = z.infer<typeof historyPageSchema>;
