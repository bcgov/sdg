import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { workspaces, type WorkspaceStatus } from '@repo/database';
import { eq } from 'drizzle-orm';

import { AUTHZ_CLIENT } from '../authz/authz-client.token.js';
import type { AuthzClient } from '../authz/openfga.client.js';
import { RoleAssignmentsService, type RoleChangeResult } from '../authz/role-assignments.service.js';
import { lockRoleChange, type Transaction } from '../authz/role-locks.js';
import { pushWorkspace, workspaceLockKey } from '../authz/sync-workspace.js';
import { isUniqueViolation } from '../common/unique-violation.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { publishedInWorkspace } from '../services/published-services.query.js';
import { editChanges, recordWorkspaceEvents, type WorkspaceActor } from './workspace-events.js';
import { listWorkspaces, readView } from './workspace-views.js';
import { refuse } from './workspace.guard.js';
import type {
  CreateWorkspaceBody,
  EditWorkspaceBody,
  WorkspaceListQuery,
  WorkspacePage,
  WorkspaceView,
} from './workspaces.schemas.js';

const NAME_TAKEN = 'A workspace with this name already exists';

/** 409 with a `name` field error: the name is taken, ignoring case. */
const nameTaken = () =>
  new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: NAME_TAKEN,
    reason: 'name-taken',
    fields: { name: NAME_TAKEN },
  });

/**
 * `created`: the workspace and its first admin are saved (`grant` says whether OpenFGA has the admin yet).
 * `refused`: the grant saved nothing, so neither did the create.
 */
export type CreateResult =
  | { outcome: 'created'; workspace: WorkspaceView; grant: RoleChangeResult }
  | { outcome: 'refused'; grant: RoleChangeResult };

/** 409 naming the services to unpublish or move before the workspace can be archived (R25). */
const hasPublishedServices = (published: { id: string; name: string }[]) =>
  new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: 'Unpublish or move this workspace’s published services before archiving it',
    reason: 'workspace-has-published-services',
    services: published,
  });

const NAME_INDEX = 'workspaces_name_lower_key';

/** Runs a write, answering a taken name as a 409 with a `name` field error. */
async function namedWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, NAME_INDEX)) throw nameTaken();
    throw error;
  }
}

/**
 * Workspaces: create with a first admin, list, read, edit, archive and restore. Every change records a
 * workspace event in its own transaction. A status change saves the row `sync = pending` and then pushes its
 * `platform` and `archived` tuples, as a role change does; a failed push leaves it pending for the sync job.
 */
@Injectable()
export class WorkspacesService {
  private readonly db: Database;
  private readonly client: AuthzClient;
  private readonly roles: RoleAssignmentsService;

  constructor(
    @InjectDatabase() db: Database,
    @Inject(AUTHZ_CLIENT) client: AuthzClient,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
  ) {
    this.db = db;
    this.client = client;
    this.roles = roles;
  }

  list(query: WorkspaceListQuery): Promise<WorkspacePage> {
    return listWorkspaces(this.db, query);
  }

  detail(workspaceId: string): Promise<WorkspaceView | undefined> {
    return readView(this.db, workspaceId);
  }

  /**
   * Creates the workspace, its `created` event and its first admin's grant in one transaction, then pushes
   * the admin's tuple and the workspace's `platform` tuple. The first admin must have signed in to the console.
   */
  async create(body: CreateWorkspaceBody, actor: WorkspaceActor): Promise<CreateResult> {
    const setup = (tx: Transaction) =>
      namedWrite(async () => {
        const [row] = await tx
          .insert(workspaces)
          .values({ name: body.name, description: body.description ?? null, createdByPrincipalId: actor.principalId })
          .returning({ id: workspaces.id });
        if (!row) throw new Error('Inserting the workspace returned nothing');
        await recordWorkspaceEvents(tx, row.id, actor, [{ kind: 'created', before: null, after: body.name }]);
        return row.id;
      });
    const { value: workspaceId, result: grant } = await this.roles.grantWith(setup, (id) => ({
      role: 'workspace-admin',
      principalId: body.firstAdminPrincipalId,
      objectId: id,
      actor: { kind: 'principal', ...actor },
      reason: 'First admin of a new workspace',
    }));
    if (workspaceId === undefined) return { outcome: 'refused', grant };
    await pushWorkspace(this.db, this.client, workspaceId);
    return { outcome: 'created', workspace: await this.required(workspaceId), grant };
  }

  /** Renames the workspace or changes its description, recording an event for each value that changed. */
  async edit(workspaceId: string, body: EditWorkspaceBody, actor: WorkspaceActor): Promise<WorkspaceView> {
    await namedWrite(() =>
      this.db.transaction(async (tx) => {
        await lockRoleChange(tx, workspaceLockKey(workspaceId));
        const current = await this.lockedRow(tx, workspaceId);
        if (current.status === 'archived') throw refuse('workspace-archived');
        const changes = editChanges(current, body);
        if (changes.length === 0) return;
        await tx
          .update(workspaces)
          .set({
            name: body.name ?? current.name,
            description: body.description === undefined ? current.description : body.description,
          })
          .where(eq(workspaces.id, workspaceId));
        await recordWorkspaceEvents(tx, workspaceId, actor, changes);
      }),
    );
    return this.required(workspaceId);
  }

  /**
   * Archives or restores the workspace: saves its status `sync = pending` with its event, then pushes the
   * `archived` tuple. Asking for the status it already has records nothing, but still pushes a pending one. A
   * workspace with published services can't be archived; publishing takes the same lock, so none can slip in (R25).
   */
  async setStatus(workspaceId: string, status: WorkspaceStatus, actor: WorkspaceActor): Promise<WorkspaceView> {
    await this.db.transaction(async (tx) => {
      await lockRoleChange(tx, workspaceLockKey(workspaceId));
      const current = await this.lockedRow(tx, workspaceId);
      if (current.status === status) return;
      if (status === 'archived') {
        const published = await publishedInWorkspace(tx, workspaceId);
        if (published.length > 0) throw hasPublishedServices(published);
      }
      await tx.update(workspaces).set({ status, sync: 'pending' }).where(eq(workspaces.id, workspaceId));
      const kind = status === 'archived' ? 'archived' : 'restored';
      await recordWorkspaceEvents(tx, workspaceId, actor, [{ kind, before: current.status, after: status }]);
    });
    await pushWorkspace(this.db, this.client, workspaceId);
    return this.required(workspaceId);
  }

  /** The workspace's row, read under its lock; the guards have already found it. */
  private async lockedRow(tx: Transaction, workspaceId: string) {
    const [row] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId));
    if (!row) throw new NotFoundException('No such workspace');
    return row;
  }

  private async required(workspaceId: string): Promise<WorkspaceView> {
    const view = await readView(this.db, workspaceId);
    if (!view) throw new NotFoundException('No such workspace');
    return view;
  }
}
