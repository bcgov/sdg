import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  type HttpException,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import type { Caller } from '../../auth/caller.js';
import { CurrentCaller } from '../../auth/current-caller.decorator.js';
import type { RoleActor } from '../../authz/role-assignments.service.js';
import { AUTHZ_UNAVAILABLE_MESSAGE } from '../../authz/roles.js';
import { idParam } from '../../common/id-schema.js';
import { PrincipalsService } from '../../principals/principals.service.js';
import { refuse, WorkspaceManageGuard, WorkspaceViewGuard } from '../workspace.guard.js';
import { workspaceIdParam } from '../workspaces.schemas.js';
import { WorkspacesService } from '../workspaces.service.js';
import {
  addMemberBodySchema,
  changeRoleBodySchema,
  memberChangeSchema,
  memberListQuerySchema,
  memberPageSchema,
  memberPeopleResultSchema,
  memberPeopleSearchSchema,
  type AddMemberBody,
  type ChangeRoleBody,
  type MemberChange,
  type MemberListQuery,
  type MemberPage,
  type MemberPeopleResult,
  type MemberPeopleSearch,
} from './members.schemas.js';
import { MembersService, type MemberChangeResult } from './members.service.js';

const principalIdParam = idParam;

const refusal = (statusCode: 403 | 409, reason: string, message: string): HttpException =>
  statusCode === 403
    ? new ForbiddenException({ statusCode, error: 'Forbidden', message, reason })
    : new ConflictException({ statusCode, error: 'Conflict', message, reason });

/** The outcomes that saved the change: in OpenFGA (`changed`), or not yet, for the sync job to push. */
const SAVED: ReadonlySet<string> = new Set(['changed', 'pending', 'failed']);

/** The exception a change that saved nothing answers with. */
function refusalOf(result: MemberChangeResult['result']): HttpException {
  if (result.outcome === 'refused') {
    if (result.reason === 'workspace-archived') return refuse(result.reason);
    if (result.reason === 'last-admin') return refusal(409, result.reason, 'A workspace needs at least one admin');
    if (result.reason === 'not-console-principal') {
      return refusal(409, result.reason, 'Only a person who has signed in to the console can be added');
    }
    return refusal(403, result.reason, 'Your role in this workspace no longer allows this');
  }
  if (result.outcome === 'in-progress') {
    return refusal(409, 'change-in-progress', 'Another change to this workspace is in progress; try again');
  }
  if (result.outcome === 'not-found') return new NotFoundException('No such principal');
  return new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
}

/** A change as this API answers it: saved (the member says whether OpenFGA has it yet), a no-op, or refused. */
function answer({ result, member }: MemberChangeResult): MemberChange {
  if (result.outcome === 'unchanged') return { changed: false, member: member ?? null };
  if (SAVED.has(result.outcome)) return { changed: true, member: member ?? null };
  throw refusalOf(result);
}

/**
 * A workspace's members: its members and console admins list them; its active admins and
 * console admins add, change and remove them and search for people to add; any member leaves. A console admin acting
 * through the platform is never listed.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description:
    'Refused by the console gate, or on the workspace (`workspace-archived`, `workspace-not-member`, `workspace-role-insufficient`, `actor-role-required`)',
})
@ApiNotFoundResponse({ description: 'No such workspace, or `not-member`' })
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/workspaces/:workspaceId/members', version: '1' })
export class MembersConsoleController {
  private readonly members: MembersService;
  private readonly workspaces: WorkspacesService;
  private readonly principals: PrincipalsService;

  constructor(
    @Inject(MembersService) members: MembersService,
    @Inject(WorkspacesService) workspaces: WorkspacesService,
    @Inject(PrincipalsService) principals: PrincipalsService,
  ) {
    this.members = members;
    this.workspaces = workspaces;
    this.principals = principals;
  }

  @Get()
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({ description: 'A page of members (`readOnly` while archived)', standardSchema: memberPageSchema })
  @ApiBadRequestResponse({ description: 'An unknown sort or order, or a limit outside 1–100' })
  async list(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Query({ schema: memberListQuerySchema }) query: MemberListQuery,
  ): Promise<MemberPage> {
    const [workspace, page] = await Promise.all([
      this.workspaces.detail(workspaceId),
      this.members.list(workspaceId, query),
    ]);
    if (!workspace) throw new NotFoundException('No such workspace');
    return { ...page, readOnly: workspace.readOnly };
  }

  @Post()
  @UseGuards(WorkspaceManageGuard)
  @ApiCreatedResponse({
    description: 'Added (`member.pending` until OpenFGA has it)',
    standardSchema: memberChangeSchema,
  })
  @ApiBadRequestResponse({ description: 'A malformed principal id or an unknown role' })
  @ApiConflictResponse({ description: '`already-member`, `not-console-principal` or `change-in-progress`' })
  async add(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Body({ schema: addMemberBodySchema }) body: AddMemberBody,
  ): Promise<MemberChange> {
    const actor = await this.actorOf(caller);
    return answer(await this.members.add(workspaceId, body.principalId, body.role, actor));
  }

  @Post('people')
  @UseGuards(WorkspaceManageGuard)
  @HttpCode(200)
  @ApiOkResponse({
    description: 'People who signed in to the console, by name, at most 20, each marked when already a member',
    standardSchema: memberPeopleResultSchema,
  })
  @ApiBadRequestResponse({ description: 'A query under 2 characters once trimmed' })
  people(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Body({ schema: memberPeopleSearchSchema }) body: MemberPeopleSearch,
  ): Promise<MemberPeopleResult> {
    return this.members.searchPeople(workspaceId, body.query);
  }

  @Post('leave')
  @UseGuards(WorkspaceViewGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'Left (`member` while OpenFGA has not taken it)', standardSchema: memberChangeSchema })
  @ApiConflictResponse({ description: '`last-admin` or `change-in-progress`' })
  async leave(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
  ): Promise<MemberChange> {
    const actor = await this.actorOf(caller);
    return answer(await this.members.remove(workspaceId, actor.principalId, actor));
  }

  @Put(':principalId')
  @UseGuards(WorkspaceManageGuard)
  @ApiOkResponse({ description: 'The member with their new role', standardSchema: memberChangeSchema })
  @ApiBadRequestResponse({ description: 'A malformed principal id or an unknown role' })
  @ApiConflictResponse({ description: '`last-admin` or `change-in-progress`' })
  async changeRole(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('principalId', principalIdParam) principalId: string,
    @Body({ schema: changeRoleBodySchema }) body: ChangeRoleBody,
  ): Promise<MemberChange> {
    const actor = await this.actorOf(caller);
    return answer(await this.members.changeRole(workspaceId, principalId, body.role, actor));
  }

  @Delete(':principalId')
  @UseGuards(WorkspaceManageGuard)
  @ApiOkResponse({
    description: 'Removed (`member` while OpenFGA has not taken it)',
    standardSchema: memberChangeSchema,
  })
  @ApiBadRequestResponse({ description: 'A malformed principal id' })
  @ApiConflictResponse({ description: '`last-admin` or `change-in-progress`' })
  async remove(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('principalId', principalIdParam) principalId: string,
  ): Promise<MemberChange> {
    const actor = await this.actorOf(caller);
    return answer(await this.members.remove(workspaceId, principalId, actor));
  }

  /** The caller with a snapshot of their name; the guard has already found their principal. */
  private async actorOf(caller: Caller): Promise<Extract<RoleActor, { kind: 'principal' }>> {
    const principal = await this.principals.findByIdentity(caller.user.issuer, caller.user.subject);
    if (principal === undefined) throw new ForbiddenException('Sign in before changing members');
    return { kind: 'principal', principalId: principal.id, name: principal.name };
  }
}
