import {
  SERVICE_EVENT_ACTOR_KINDS,
  SERVICE_EVENT_KINDS,
  SERVICE_SOURCE_TYPES,
  SERVICE_STATUSES,
  SERVICE_VERSION_STATES,
} from '@repo/database';
import { z } from 'zod';

import { enteredText } from '../common/entered-text.js';
import { idSchema } from '../common/id-schema.js';
import { cursorPageSchema, cursorQuerySchema, numberedPageSchema, numberedQuerySchema } from '../common/list-query.js';
import { localizedTextSchema } from '../common/localized-text.js';
import { requiredPropertySchema } from './service-completeness.js';
import { serviceContentInputSchema, serviceContentSchema, serviceNameSchema } from './service-content.schemas.js';

export { idParam as serviceIdParam, idParam as versionIdParam } from '../common/id-schema.js';

/** An open version's state as lists and pages show it: a draft that was returned is marked so (R21). */
const OPEN_STATES = ['draft', 'returned', 'in_review'] as const;
export type OpenState = (typeof OPEN_STATES)[number];
const DISPLAY_STATES = [...OPEN_STATES, ...SERVICE_STATUSES] as const;
export type DisplayState = (typeof DISPLAY_STATES)[number];

/** POST …/services: only a name. Strict, so that naming a source type is refused instead of ignored (R13). */
export const createServiceBodySchema = z.strictObject({ name: serviceNameSchema });
export type CreateServiceBody = z.output<typeof createServiceBodySchema>;

/** The version and revision an action on the open version was read at (R34, KTD8). */
export const openVersionSchema = z.object({ versionId: idSchema, revision: z.int().positive() });
export type OpenVersion = z.output<typeof openVersionSchema>;

/**
 * PUT …/draft: the open version and its new content. `content` is only described here, for OpenAPI; the handler's own
 * `content` parameter validates it, so that its messages start inside the content (`hasChannel.1.…`).
 */
export const saveDraftBodySchema = openVersionSchema.extend({
  content: z.unknown().meta(z.toJSONSchema(serviceContentInputSchema, { io: 'input' })),
});

/** `openVersionSchema` as a query, for DELETE …/draft. */
export const openVersionQuerySchema = z.object({ versionId: idSchema, revision: z.coerce.number().int().positive() });

const RETURN_COMMENT_MAX = 1000;

/** POST …/return: the version in review, and what its workspace should change (R16). */
export const returnBodySchema = openVersionSchema.extend({
  comment: enteredText().trim().min(1).max(RETURN_COMMENT_MAX),
});
export type ReturnBody = z.output<typeof returnBodySchema>;

/** POST …/move: the workspace to move the service to (R26). */
export const moveServiceBodySchema = z.object({ workspaceId: idSchema });
export type MoveServiceBody = z.output<typeof moveServiceBodySchema>;

/**
 * GET …/services: search the name shown, filter by state (`published` includes one with an open draft, which the
 * draft's state finds too), sort by name (default) or last change, newest first. The service id breaks ties.
 */
export const serviceListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', updatedAt: 'desc' },
  defaultSort: 'name',
  filters: { state: z.enum(DISPLAY_STATES).optional() },
});
export type ServiceListQuery = z.output<typeof serviceListQuerySchema>;

const personSchema = z.object({ id: z.uuid(), name: z.string() });
export type Person = z.infer<typeof personSchema>;

/** `name` is the open version's when there is one (R21). `openState`: the state of that version, or null. */
const serviceListItemSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  state: z.enum(DISPLAY_STATES),
  status: z.enum(SERVICE_STATUSES),
  openState: z.enum(OPEN_STATES).nullable(),
  updatedAt: z.iso.datetime(),
  editedBy: personSchema.nullable(),
});
export type ServiceListItem = z.infer<typeof serviceListItemSchema>;
export const servicePageSchema = numberedPageSchema(serviceListItemSchema);
export type ServicePage = z.infer<typeof servicePageSchema>;

/** One version. `missing`: what it still needs to be published (R8). `createdBy` and `editedBy` are null once imported. */
export const serviceVersionSchema = z.object({
  id: z.uuid(),
  revision: z.int().positive(),
  state: z.enum(SERVICE_VERSION_STATES),
  returnComment: z.string().nullable(),
  createdBy: personSchema.nullable(),
  editedBy: personSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  missing: z.array(requiredPropertySchema),
  content: serviceContentSchema,
});
export type ServiceVersionView = z.infer<typeof serviceVersionSchema>;

/**
 * A service as its workspace sees it: the version being written or reviewed (`open`), and the latest published one,
 * which stays after unpublishing.
 */
export const consoleServiceSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  sourceType: z.enum(SERVICE_SOURCE_TYPES),
  status: z.enum(SERVICE_STATUSES),
  state: z.enum(DISPLAY_STATES),
  deletable: z.boolean(),
  firstPublishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  open: serviceVersionSchema.nullable(),
  published: serviceVersionSchema.nullable(),
});
export type ConsoleService = z.infer<typeof consoleServiceSchema>;

/**
 * One step in a service's history (R22). `author` is who last saved the version a `published` step published,
 * `reason` a return's comment or an import's reason, and `before` and `after` the names of a move's workspaces.
 */
const serviceEventSchema = z.object({
  id: z.int().positive(),
  kind: z.enum(SERVICE_EVENT_KINDS),
  at: z.iso.datetime(),
  actor: z.object({
    kind: z.enum(SERVICE_EVENT_ACTOR_KINDS),
    id: z.uuid().nullable(),
    name: z.string().nullable(),
  }),
  author: personSchema.nullable(),
  reason: z.string().nullable(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  versionId: z.uuid().nullable(),
});
export type ServiceEventView = z.infer<typeof serviceEventSchema>;

/** GET …/history: the service's steps, newest first. */
export const serviceHistoryQuerySchema = cursorQuerySchema({});
export type ServiceHistoryQuery = z.output<typeof serviceHistoryQuerySchema>;
export const serviceHistoryPageSchema = cursorPageSchema(serviceEventSchema);
export type ServiceHistoryPage = z.infer<typeof serviceHistoryPageSchema>;
