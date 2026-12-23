import { ForbiddenException } from '@nestjs/common';

import type { Caller } from '../auth/caller.js';
import type { PrincipalsService } from '../principals/principals.service.js';
import type { WorkspaceActor } from '../workspaces/workspace-events.js';

/** The caller with a snapshot of their name; the guard has already found their principal. */
export async function actorOf(principals: PrincipalsService, { user }: Caller): Promise<WorkspaceActor> {
  const principal = await principals.findByIdentity(user.issuer, user.subject);
  if (principal === undefined) throw new ForbiddenException('Sign in before changing services');
  return { principalId: principal.id, name: principal.name };
}
