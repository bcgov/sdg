import {
  SYNC_STATES,
  WORKSPACE_EVENT_ACTOR_KINDS,
  WORKSPACE_EVENT_KINDS,
  WORKSPACE_ROLES,
  WORKSPACE_STATUSES,
} from '@repo/database';
import { z } from 'zod';

import { roleEventSchema } from '../authz/authz.schemas.js';
import { enteredText } from '../common/entered-text.js';
import { idSchema } from '../common/id-schema.js';
import { LIST_DEFAULT_LIMIT, LIST_MAX_LIMIT, numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';

export const WORKSPACE_NAME_MAX = 100;
export const WORKSPACE_DESCRIPTION_MAX = 500;

const nameSchema = enteredText().trim().min(1).max(WORKSPACE_NAME_MAX);
/** Blank is no description. */
const descriptionSchema = enteredText()
  .trim()
  .max(WORKSPACE_DESCRIPTION_MAX)
  .transform((value) => value || null)
  .nullable();

/** The `:workspaceId` path parameter. */
export { idParam as workspaceIdParam } from '../common/id-schema.js';

/** POST /api/v1/console/workspaces: the name, an optional description and the first workspace admin. */
export const createWorkspaceBodySchema = z.object({
  name: nameSchema,
  description: descriptionSchema.optional(),
  firstAdminPrincipalId: idSchema,
});
export type CreateWorkspaceBody = z.output<typeof createWorkspaceBodySchema>;

/** PATCH /api/v1/console/workspaces/:workspaceId: the name, the description, or both. */
export const editWorkspaceBodySchema = z
  .object({ name: nameSchema.optional(), description: descriptionSchema.optional() })
  .refine(({ name, description }) => name !== undefined || description !== undefined, {
    message: 'Send a name, a description, or both',
  });
export type EditWorkspaceBody = z.output<typeof editWorkspaceBodySchema>;

/**
 * GET /api/v1/console/workspaces: search by name, filter by status, sort by name (default) or creation, newest
 * first. The workspace id breaks ties.
 */
export const workspaceListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', createdAt: 'desc' },
  defaultSort: 'name',
  filters: { status: z.enum(WORKSPACE_STATUSES).optional() },
});
export type WorkspaceListQuery = z.output<typeof workspaceListQuerySchema>;

const personSchema = z.object({ principalId: z.uuid(), displayName: z.string().nullable() });

/**
 * A workspace as the platform pages and the workspace overview show it. `sync` is `pending` while OpenFGA
 * doesn't yet match its status (an archive or restore not yet pushed). `readOnly`: archived, so only Restore applies.
 * `admins` and `memberCount` count active memberships.
 */
export const workspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(WORKSPACE_STATUSES),
  sync: z.enum(SYNC_STATES),
  readOnly: z.boolean(),
  admins: z.array(personSchema),
  memberCount: z.int().nonnegative(),
  createdBy: personSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type WorkspaceView = z.infer<typeof workspaceSchema>;

export const workspacePageSchema = numberedPageSchema(workspaceSchema);
export type WorkspacePage = z.infer<typeof workspacePageSchema>;

/**
 * One workspace event: who made it, and the value before and after (a name, a description, a tuple). `reason` is
 * `authz-reconcile --repair` on the sync job's `sync-repaired` events, as on its role history rows, else null.
 */
export const workspaceEventSchema = z.object({
  id: z.int().positive(),
  kind: z.enum(WORKSPACE_EVENT_KINDS),
  actor: z.object({
    kind: z.enum(WORKSPACE_EVENT_ACTOR_KINDS),
    principalId: z.uuid().nullable(),
    name: z.string().nullable(),
  }),
  before: z.string().nullable(),
  after: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type WorkspaceEventView = z.infer<typeof workspaceEventSchema>;

/** The opaque cursor of one Activity item: its time, source and id. */
const activityCursorSchema = z.string().regex(/^[\w-]+$/);

/**
 * GET /api/v1/console/workspaces/:workspaceId/activity: a cursor list over two histories, so its cursors are
 * opaque strings rather than ids. `before` reads older items, `after` newer; both together are refused.
 */
export const activityQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(LIST_MAX_LIMIT).default(LIST_DEFAULT_LIMIT),
    before: activityCursorSchema.optional(),
    after: activityCursorSchema.optional(),
  })
  .refine(({ before, after }) => before === undefined || after === undefined, {
    message: 'Send before or after, not both',
    path: ['after'],
  });
export type ActivityQuery = z.output<typeof activityQuerySchema>;

/** One Activity item: a workspace event or a role change on the workspace, with its cursor. */
export const activityItemSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('workspace'), cursor: z.string(), event: workspaceEventSchema }),
  z.object({ source: z.literal('role'), cursor: z.string(), event: roleEventSchema }),
]);
export type ActivityItem = z.infer<typeof activityItemSchema>;

export const activityPageSchema = z.object({
  items: z.array(activityItemSchema),
  older: z.string().nullable(),
  newer: z.string().nullable(),
});
export type ActivityPage = z.infer<typeof activityPageSchema>;

/**
 * GET /api/v1/console/me/workspaces: the caller's active workspaces with their effective role (`admin`
 * with `viaPlatform` when a console admin acts through the platform, whatever role they also hold) and their own `memberRole`.
 */
export const myWorkspacesSchema = z.object({
  isPlatformAdmin: z.boolean(),
  workspaces: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      role: z.enum(WORKSPACE_ROLES),
      viaPlatform: z.boolean(),
      memberRole: z.enum(WORKSPACE_ROLES),
    }),
  ),
});
export type MyWorkspaces = z.infer<typeof myWorkspacesSchema>;

/** GET /api/v1/console/dashboard: workspace, console user and portal user counts, and the latest role changes. */
export const dashboardSchema = z.object({
  workspaces: z.object({ active: z.int().nonnegative(), archived: z.int().nonnegative() }),
  consoleUsers: z.int().nonnegative(),
  portalUsers: z.int().nonnegative(),
  recentRoleChanges: z.array(roleEventSchema),
});
export type Dashboard = z.infer<typeof dashboardSchema>;
