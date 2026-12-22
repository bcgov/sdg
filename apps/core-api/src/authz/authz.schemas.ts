import { ROLE_ASSIGNMENT_ACTIONS, ROLE_ASSIGNMENT_ACTOR_KINDS } from '@repo/database';
import { z } from 'zod';

import { cursorPageSchema, cursorQuerySchema, numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';
import { ROLE_NAMES } from './roles.js';

/** The roles of this release. */
export const roleNameSchema = z.enum(ROLE_NAMES);

/** One grant or revoke (R13, R17, R22): `role-history.query.ts`'s `RoleEventView`. */
export const roleEventSchema = z.object({
  id: z.int().positive(),
  role: roleNameSchema.nullable(),
  relation: z.string(),
  object: z.string(),
  action: z.enum(ROLE_ASSIGNMENT_ACTIONS),
  status: z.enum(['applied', 'unconfirmed']),
  subject: z.object({ principalId: z.uuid(), name: z.string().nullable() }),
  workspace: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(),
  actor: z.object({
    kind: z.enum(ROLE_ASSIGNMENT_ACTOR_KINDS),
    principalId: z.uuid().nullable(),
    name: z.string().nullable(),
  }),
  reason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

/** GET /api/v1/console/role-history?principalId=&limit=&before=|after= (R17, R18, KTD13). */
export const roleHistoryQuerySchema = cursorQuerySchema({ principalId: z.uuid().optional() });
export type RoleHistoryQueryInput = z.output<typeof roleHistoryQuerySchema>;

/** Every grant and revoke newest first, with the cursors for the next older and newer pages (KTD13). */
export const roleHistoryPageSchema = cursorPageSchema(roleEventSchema);

/** The longest reason a grant or revoke accepts. */
export const ROLE_REASON_MAX = 500;

/** PUT and DELETE /api/v1/console/admins/:principalId: why, trimmed, 1–500 characters (R7). */
export const roleChangeBodySchema = z.object({ reason: z.string().trim().min(1).max(ROLE_REASON_MAX) });
export type RoleChangeBody = z.infer<typeof roleChangeBodySchema>;

/** A grant or revoke's answer (KTD10): the history event when it changed something, else `changed: false` (R15). */
export const roleChangeResponseSchema = z.discriminatedUnion('changed', [
  z.object({ changed: z.literal(true), event: roleEventSchema }),
  z.object({ changed: z.literal(false) }),
]);
export type RoleChangeResponse = z.infer<typeof roleChangeResponseSchema>;

/**
 * GET /api/v1/console/admins (KTD13): search by name or email; sort by name (default), email or when admin was last
 * granted, newest first. The principal id breaks ties.
 */
export const adminListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', email: 'asc', grantedAt: 'desc' },
  defaultSort: 'name',
  filters: {},
});
export type AdminListQuery = z.output<typeof adminListQuerySchema>;
export type AdminSortColumn = AdminListQuery['sort'];

/** A current console admin. `grantedAt`: their latest applied grant in the history, null if it holds none. */
export const adminSchema = z.object({
  principalId: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  grantedAt: z.iso.datetime().nullable(),
});
export type AdminView = z.infer<typeof adminSchema>;

export const adminPageSchema = numberedPageSchema(adminSchema);
export type AdminPage = z.infer<typeof adminPageSchema>;
