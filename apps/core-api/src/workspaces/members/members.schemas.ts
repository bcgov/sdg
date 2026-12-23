import { WORKSPACE_ROLES } from '@repo/database';
import { z } from 'zod';

import { enteredText } from '../../common/entered-text.js';
import { idSchema } from '../../common/id-schema.js';
import { numberedPageSchema, numberedQuerySchema } from '../../common/list-query.js';

const roleSchema = z.enum(WORKSPACE_ROLES);

/**
 * A member: their one role and whether OpenFGA has it yet. `access`: saved, not yet in OpenFGA, so they
 * can't open the workspace yet. `removal`: removed (or left), not yet in OpenFGA, so they keep their old access.
 */
export const memberSchema = z.object({
  principalId: z.uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  role: roleSchema,
  pending: z.enum(['access', 'removal']).nullable(),
});
export type MemberView = z.infer<typeof memberSchema>;

/**
 * GET /api/v1/console/workspaces/:workspaceId/members: search by name or email; sort by name (default), email or role
 * (admin, editor, viewer). The principal id breaks ties.
 */
export const memberListQuerySchema = numberedQuerySchema({
  sort: { name: 'asc', email: 'asc', role: 'asc' },
  defaultSort: 'name',
  filters: {},
});
export type MemberListQuery = z.output<typeof memberListQuerySchema>;

/** A page of members; `readOnly` while the workspace is archived (only a console admin reads it then). */
export const memberPageSchema = numberedPageSchema(memberSchema).extend({ readOnly: z.boolean() });
export type MemberPage = z.infer<typeof memberPageSchema>;

/** POST …/members: whom to add, and their role, viewer unless chosen. */
export const addMemberBodySchema = z.object({ principalId: idSchema, role: roleSchema.default('viewer') });
export type AddMemberBody = z.output<typeof addMemberBodySchema>;

/** PUT …/members/:principalId: the member's new role. */
export const changeRoleBodySchema = z.object({ role: roleSchema });
export type ChangeRoleBody = z.output<typeof changeRoleBodySchema>;

/**
 * A member change's answer: whether it changed anything, and the member afterwards (pending until OpenFGA has it),
 * or null once they are no longer a member.
 */
export const memberChangeSchema = z.object({ changed: z.boolean(), member: memberSchema.nullable() });
export type MemberChange = z.infer<typeof memberChangeSchema>;

/** POST …/members/people: a partial name or email, in the body to keep it out of request logs. */
export const memberPeopleSearchSchema = z.object({ query: enteredText().trim().min(2) });
export type MemberPeopleSearch = z.output<typeof memberPeopleSearchSchema>;

/** People who signed in to the console, never residents; `member` when already in the workspace. */
export const memberPeopleResultSchema = z.object({
  results: z.array(
    z.object({ principalId: z.uuid(), displayName: z.string(), email: z.string().nullable(), member: z.boolean() }),
  ),
  more: z.boolean(),
});
export type MemberPeopleResult = z.infer<typeof memberPeopleResultSchema>;
