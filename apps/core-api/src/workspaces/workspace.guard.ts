import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { workspaceMembers, workspaces } from '@repo/database';
import { and, eq } from 'drizzle-orm';

import type { CallerRequest } from '../auth/caller.js';
import { ConsoleGate, type AdmittedCaller } from '../auth/console-gate.js';
import { PrincipalResolver } from '../auth/principal.resolver.js';
import { AUTHZ_CLIENT } from '../authz/authz-client.token.js';
import type { AuthzClient } from '../authz/openfga.client.js';
import { AUTHZ_UNAVAILABLE_MESSAGE, userOf } from '../authz/roles.js';
import { workspaceObject } from '../authz/sync-workspace.js';
import { idSchema } from '../common/id-schema.js';
import { InjectDatabase, type Database } from '../database/database.module.js';

/**
 * The 403 reasons of a refused workspace request, all shown in place by console-web: the workspace is
 * archived, the caller isn't a member of it, or their role there doesn't allow the action.
 */
export const WORKSPACE_REFUSALS = {
  'workspace-archived': 'This workspace is archived',
  'workspace-not-member': 'You are not a member of this workspace',
  'workspace-role-insufficient': 'Your role in this workspace does not allow this',
} as const;

export type WorkspaceRefusal = keyof typeof WORKSPACE_REFUSALS;

/** A workspace refusal: 403 with the reason console-web reads. */
export const refuse = (reason: WorkspaceRefusal) =>
  new ForbiddenException({ statusCode: 403, error: 'Forbidden', message: WORKSPACE_REFUSALS[reason], reason });

/** What the route needs on the `:workspaceId` object: to view it, to edit its content, or to manage it. */
export type WorkspaceAccess = 'view' | 'edit' | 'manage';

/**
 * Workspace routes: the console gate first (so `self_service` applies), then OpenFGA on exactly the
 * workspace in the path: `can_view` (or, for a console admin, `can_view_archived`, read-only), `can_edit` or
 * `can_manage`. An `edit` or `manage` route also needs the caller's own membership to be an active row with a role that
 * allows it, unless they are a console admin, so a member whose removal is pending keeps read access only. A refusal
 * reads the tables once for its reason.
 */
export abstract class WorkspaceGuard implements CanActivate {
  private readonly logger = new Logger(WorkspaceGuard.name);
  protected abstract readonly access: WorkspaceAccess;
  private readonly resolver: PrincipalResolver;
  private readonly gate: ConsoleGate;
  private readonly authz: AuthzClient;
  private readonly db: Database;

  constructor(resolver: PrincipalResolver, gate: ConsoleGate, authz: AuthzClient, db: Database) {
    this.resolver = resolver;
    this.gate = gate;
    this.authz = authz;
    this.db = db;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CallerRequest & { params?: Record<string, string> }>();
    const caller = await this.resolver.resolve(request);
    if (caller.kind !== 'console-user') throw new ForbiddenException();
    const admitted = await this.gate.admitted(caller);
    const parsed = idSchema.safeParse(request.params?.['workspaceId']);
    if (!parsed.success) throw new BadRequestException('Malformed workspace id');
    const workspaceId = parsed.data;
    if (this.access === 'view') return this.requireView(admitted, workspaceId);
    if (this.access === 'edit') return this.requireEdit(admitted, workspaceId);
    return this.requireManage(admitted, workspaceId);
  }

  private async requireView(admitted: AdmittedCaller, workspaceId: string): Promise<boolean> {
    if (await this.allows(admitted, 'can_view', workspaceId)) return true;
    if (admitted.platformAdmin && (await this.allows(admitted, 'can_view_archived', workspaceId))) return true;
    throw await this.refusal(admitted, workspaceId);
  }

  private async requireEdit(admitted: AdmittedCaller, workspaceId: string): Promise<boolean> {
    if (!(await this.allows(admitted, 'can_edit', workspaceId))) throw await this.refusal(admitted, workspaceId);
    if (admitted.platformAdmin) return true;
    const own = await this.membership(admitted.principalId, workspaceId);
    if (own?.state === 'active' && (own.role === 'editor' || own.role === 'admin')) return true;
    throw refuse('workspace-role-insufficient');
  }

  private async requireManage(admitted: AdmittedCaller, workspaceId: string): Promise<boolean> {
    if (!(await this.allows(admitted, 'can_manage', workspaceId))) throw await this.refusal(admitted, workspaceId);
    if (admitted.platformAdmin) return true;
    const own = await this.membership(admitted.principalId, workspaceId);
    if (own?.state === 'active' && own.role === 'admin') return true;
    throw refuse('workspace-role-insufficient');
  }

  private async allows(admitted: AdmittedCaller, relation: string, workspaceId: string): Promise<boolean> {
    const tuple = { user: userOf(admitted.principalId), relation, object: workspaceObject(workspaceId) };
    const result = await this.authz.check(tuple);
    if (result !== 'unavailable') return result === 'allowed';
    this.logger.warn({ msg: 'Refused a workspace request: OpenFGA could not answer the check', relation });
    throw new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
  }

  /** Why OpenFGA refused: no such workspace (404), archived, not a member, or a role that doesn't allow it. */
  private async refusal(admitted: AdmittedCaller, workspaceId: string): Promise<Error> {
    const [[workspace], own] = await Promise.all([
      this.db.select({ status: workspaces.status }).from(workspaces).where(eq(workspaces.id, workspaceId)),
      this.membership(admitted.principalId, workspaceId),
    ]);
    if (!workspace) return new NotFoundException('No such workspace');
    if (workspace.status === 'archived') return refuse('workspace-archived');
    if (own?.state !== 'active') return refuse('workspace-not-member');
    return refuse('workspace-role-insufficient');
  }

  private async membership(principalId: string, workspaceId: string) {
    const [row] = await this.db
      .select({ role: workspaceMembers.role, state: workspaceMembers.state })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.principalId, principalId)));
    return row;
  }
}

/** Workspace read routes: members of any role, and console admins (read-only while archived). */
@Injectable()
export class WorkspaceViewGuard extends WorkspaceGuard {
  protected readonly access = 'view';

  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(ConsoleGate) gate: ConsoleGate,
    @Inject(AUTHZ_CLIENT) authz: AuthzClient,
    @InjectDatabase() db: Database,
  ) {
    super(resolver, gate, authz, db);
  }
}

/** Changes to a workspace's content: its active editors and admins, and console admins, while it is active. */
@Injectable()
export class WorkspaceEditGuard extends WorkspaceGuard {
  protected readonly access = 'edit';

  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(ConsoleGate) gate: ConsoleGate,
    @Inject(AUTHZ_CLIENT) authz: AuthzClient,
    @InjectDatabase() db: Database,
  ) {
    super(resolver, gate, authz, db);
  }
}

/** Workspace changes: its active admins and console admins, while it is active. */
@Injectable()
export class WorkspaceManageGuard extends WorkspaceGuard {
  protected readonly access = 'manage';

  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(ConsoleGate) gate: ConsoleGate,
    @Inject(AUTHZ_CLIENT) authz: AuthzClient,
    @InjectDatabase() db: Database,
  ) {
    super(resolver, gate, authz, db);
  }
}
