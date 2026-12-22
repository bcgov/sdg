import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { workspaceMembers, type WorkspaceRole } from '@repo/database';
import { and, eq, inArray } from 'drizzle-orm';

import { RoleAssignmentsService, type RoleActor, type RoleChangeResult } from '../../authz/role-assignments.service.js';
import { lockRoleChange, type Transaction } from '../../authz/role-locks.js';
import { workspaceRoleOf } from '../../authz/roles.js';
import { workspaceLockKey } from '../../authz/sync-workspace.js';
import { InjectDatabase, type Database } from '../../database/database.module.js';
import { PeopleSearchService } from '../../principals/people-search.service.js';
import { listMembers, readMember } from './member-views.js';
import type { MemberListQuery, MemberPage, MemberPeopleResult, MemberView } from './members.schemas.js';

/** A change's result, with the member as saved afterwards (undefined once they are no longer a member). */
export interface MemberChangeResult {
  result: RoleChangeResult;
  member: MemberView | undefined;
}

const notMember = () =>
  new NotFoundException({ statusCode: 404, error: 'Not Found', message: 'Not a member', reason: 'not-member' });

const alreadyMember = () =>
  new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: 'This person is already a member of this workspace',
    reason: 'already-member',
  });

/**
 * A workspace's members: every change goes through `RoleAssignmentsService` under the
 * workspace's lock, which applies the last-admin rule and the actor's own role; a change OpenFGA
 * hasn't taken yet is saved and listed as pending.
 */
@Injectable()
export class MembersService {
  private readonly db: Database;
  private readonly roles: RoleAssignmentsService;
  private readonly people: PeopleSearchService;

  constructor(
    @InjectDatabase() db: Database,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
    @Inject(PeopleSearchService) people: PeopleSearchService,
  ) {
    this.db = db;
    this.roles = roles;
    this.people = people;
  }

  list(workspaceId: string, query: MemberListQuery): Promise<Omit<MemberPage, 'readOnly'>> {
    return listMembers(this.db, workspaceId, query);
  }

  /** Adds a person who isn't an active member; 409 `already-member` otherwise, checked under the lock. */
  add(workspaceId: string, principalId: string, role: WorkspaceRole, actor: RoleActor): Promise<MemberChangeResult> {
    return this.grantIf(workspaceId, principalId, role, actor, (current) => {
      if (current?.state === 'active') throw alreadyMember();
    });
  }

  /** Changes an active member's role as one change; 404 `not-member` when they aren't one. */
  changeRole(
    workspaceId: string,
    principalId: string,
    role: WorkspaceRole,
    actor: RoleActor,
  ): Promise<MemberChangeResult> {
    return this.grantIf(workspaceId, principalId, role, actor, (current) => {
      if (current?.state !== 'active') throw notMember();
    });
  }

  /**
   * Removes the member's role, or the caller's own when they leave, whichever role they hold when the workspace's
   * lock is taken; 404 `not-member` when there is none.
   */
  async remove(workspaceId: string, principalId: string, actor: RoleActor): Promise<MemberChangeResult> {
    const setup = async (tx: Transaction) => {
      await lockRoleChange(tx, workspaceLockKey(workspaceId));
      const current = await this.row(tx, workspaceId, principalId);
      if (!current) throw notMember();
      return current.role;
    };
    const { result } = await this.roles.revokeWith(setup, (role) => ({
      role: workspaceRoleOf(role),
      principalId,
      objectId: workspaceId,
      actor,
    }));
    return { result, member: await readMember(this.db, workspaceId, principalId) };
  }

  /** Console principals matching the query, each marked when already an active member. */
  async searchPeople(workspaceId: string, query: string): Promise<MemberPeopleResult> {
    const { results, more } = await this.people.searchConsole(query);
    const ids = results.map(({ principalId }) => principalId);
    const members =
      ids.length === 0
        ? []
        : await this.db
            .select({ principalId: workspaceMembers.principalId })
            .from(workspaceMembers)
            .where(
              and(
                eq(workspaceMembers.workspaceId, workspaceId),
                eq(workspaceMembers.state, 'active'),
                inArray(workspaceMembers.principalId, ids),
              ),
            );
    const memberIds = new Set(members.map(({ principalId }) => principalId));
    return {
      results: results.map(({ principalId, displayName, email }) => ({
        principalId,
        displayName,
        email,
        member: memberIds.has(principalId),
      })),
      more,
    };
  }

  /** Grants the role after `check` passes on the person's row, read under the workspace lock the grant then takes. */
  private async grantIf(
    workspaceId: string,
    principalId: string,
    role: WorkspaceRole,
    actor: RoleActor,
    check: (current: { state: string } | undefined) => void,
  ): Promise<MemberChangeResult> {
    const setup = async (tx: Transaction) => {
      await lockRoleChange(tx, workspaceLockKey(workspaceId));
      check(await this.row(tx, workspaceId, principalId));
    };
    const { result } = await this.roles.grantWith(setup, () => ({
      role: workspaceRoleOf(role),
      principalId,
      objectId: workspaceId,
      actor,
    }));
    return { result, member: await readMember(this.db, workspaceId, principalId) };
  }

  private async row(db: Pick<Database, 'select'>, workspaceId: string, principalId: string) {
    const [row] = await db
      .select({ role: workspaceMembers.role, state: workspaceMembers.state })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.principalId, principalId)));
    return row;
  }
}
