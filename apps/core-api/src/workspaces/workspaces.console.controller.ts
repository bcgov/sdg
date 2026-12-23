import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  type HttpException,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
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
import { z } from 'zod';

import { PlatformGuard } from '../auth/audience.guards.js';
import type { Caller } from '../auth/caller.js';
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import type { RoleChangeResult } from '../authz/role-assignments.service.js';
import { AUTHZ_UNAVAILABLE_MESSAGE } from '../authz/roles.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { readWorkspaceActivity } from './workspace-activity.query.js';
import type { WorkspaceActor } from './workspace-events.js';
import { WorkspaceManageGuard, WorkspaceViewGuard } from './workspace.guard.js';
import {
  activityPageSchema,
  activityQuerySchema,
  createWorkspaceBodySchema,
  editWorkspaceBodySchema,
  workspaceIdParam,
  workspaceListQuerySchema,
  workspacePageSchema,
  workspaceSchema,
  type ActivityPage,
  type ActivityQuery,
  type CreateWorkspaceBody,
  type EditWorkspaceBody,
  type WorkspaceListQuery,
  type WorkspacePage,
  type WorkspaceView,
} from './workspaces.schemas.js';
import { WorkspacesService } from './workspaces.service.js';

/** POST /api/v1/console/workspaces's answer: the workspace, and whether OpenFGA has its first admin yet. */
const createdSchema = z.object({ workspace: workspaceSchema, firstAdminAccess: z.enum(['applied', 'pending']) });
type Created = z.infer<typeof createdSchema>;

const refusal = (statusCode: 403 | 409, reason: string, message: string): HttpException =>
  statusCode === 403
    ? new ForbiddenException({ statusCode, error: 'Forbidden', message, reason })
    : new ConflictException({ statusCode, error: 'Conflict', message, reason });

/** The exception a create answers when its first admin's grant saved nothing, so neither did the create. */
function createRefusal(grant: RoleChangeResult): HttpException {
  if (grant.outcome === 'not-found') return new NotFoundException('No such principal');
  if (grant.outcome === 'in-progress') return refusal(409, 'change-in-progress', 'Another change is in progress');
  if (grant.outcome === 'refused' && grant.reason === 'not-console-principal') {
    return refusal(409, grant.reason, 'Only a person who has signed in to the console can be a workspace admin');
  }
  if (grant.outcome === 'refused' && grant.reason === 'actor-role-required') {
    return refusal(403, grant.reason, 'You no longer hold console admin, so you cannot create workspaces');
  }
  return new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
}

/**
 * Workspaces: console admins list, create, archive and restore them and read their
 * Activity; a workspace's members read it, and its admins edit its name and description.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description:
    'Refused by the console gate, not a console admin (`platform-admin-required`), or refused on the workspace (`workspace-archived`, `workspace-not-member`, `workspace-role-insufficient`)',
})
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/workspaces', version: '1' })
export class WorkspacesConsoleController {
  private readonly workspaces: WorkspacesService;
  private readonly principals: PrincipalsService;
  private readonly db: Database;

  constructor(
    @Inject(WorkspacesService) workspaces: WorkspacesService,
    @Inject(PrincipalsService) principals: PrincipalsService,
    @InjectDatabase() db: Database,
  ) {
    this.workspaces = workspaces;
    this.principals = principals;
    this.db = db;
  }

  @Get()
  @UseGuards(PlatformGuard)
  @ApiOkResponse({ description: 'A page of every workspace', standardSchema: workspacePageSchema })
  @ApiBadRequestResponse({ description: 'An unknown sort, order or status, or a limit outside 1–100' })
  list(@Query({ schema: workspaceListQuerySchema }) query: WorkspaceListQuery): Promise<WorkspacePage> {
    return this.workspaces.list(query);
  }

  @Post()
  @UseGuards(PlatformGuard)
  @ApiCreatedResponse({ description: 'The workspace, active, with its first admin', standardSchema: createdSchema })
  @ApiBadRequestResponse({ description: 'A missing or too long name, a too long description, or a malformed id' })
  @ApiNotFoundResponse({ description: 'No such principal for the first admin' })
  @ApiConflictResponse({ description: '`name-taken` (with a `name` field error), `not-console-principal`' })
  async create(
    @CurrentCaller() caller: Caller,
    @Body({ schema: createWorkspaceBodySchema }) body: CreateWorkspaceBody,
  ): Promise<Created> {
    const result = await this.workspaces.create(body, await this.actorOf(caller));
    if (result.outcome === 'refused') throw createRefusal(result.grant);
    return {
      workspace: result.workspace,
      firstAdminAccess: result.grant.outcome === 'changed' ? 'applied' : 'pending',
    };
  }

  @Get(':workspaceId')
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({ description: 'The workspace (`readOnly` while archived)', standardSchema: workspaceSchema })
  @ApiNotFoundResponse({ description: 'No such workspace' })
  async detail(@Param('workspaceId', workspaceIdParam) workspaceId: string): Promise<WorkspaceView> {
    const view = await this.workspaces.detail(workspaceId);
    if (!view) throw new NotFoundException('No such workspace');
    return view;
  }

  @Patch(':workspaceId')
  @UseGuards(WorkspaceManageGuard)
  @ApiOkResponse({ description: 'The workspace after the edit', standardSchema: workspaceSchema })
  @ApiBadRequestResponse({ description: 'Neither a name nor a description, or one too long' })
  @ApiConflictResponse({ description: '`name-taken`, with a `name` field error' })
  async edit(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Body({ schema: editWorkspaceBodySchema }) body: EditWorkspaceBody,
  ): Promise<WorkspaceView> {
    return this.workspaces.edit(workspaceId, body, await this.actorOf(caller));
  }

  @Post(':workspaceId/archive')
  @UseGuards(PlatformGuard)
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The workspace, archived (`sync` pending until OpenFGA has it)',
    standardSchema: workspaceSchema,
  })
  @ApiNotFoundResponse({ description: 'No such workspace' })
  @ApiConflictResponse({ description: '`workspace-has-published-services`, with their ids and names as `services`' })
  async archive(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
  ): Promise<WorkspaceView> {
    return this.workspaces.setStatus(workspaceId, 'archived', await this.actorOf(caller));
  }

  @Post(':workspaceId/restore')
  @UseGuards(PlatformGuard)
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The workspace, active (`sync` pending until OpenFGA has it)',
    standardSchema: workspaceSchema,
  })
  @ApiNotFoundResponse({ description: 'No such workspace' })
  async restore(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
  ): Promise<WorkspaceView> {
    return this.workspaces.setStatus(workspaceId, 'active', await this.actorOf(caller));
  }

  @Get(':workspaceId/activity')
  @UseGuards(PlatformGuard)
  @ApiOkResponse({ description: 'Workspace events and role changes, newest first', standardSchema: activityPageSchema })
  @ApiBadRequestResponse({ description: 'A limit outside 1–100, a malformed cursor, or both before and after' })
  @ApiNotFoundResponse({ description: 'No such workspace' })
  async activity(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Query({ schema: activityQuerySchema }) query: ActivityQuery,
  ): Promise<ActivityPage> {
    if (!(await this.workspaces.detail(workspaceId))) throw new NotFoundException('No such workspace');
    return readWorkspaceActivity(this.db, workspaceId, query);
  }

  /** The caller with a snapshot of their name; the guard has already found their principal. */
  private async actorOf(caller: Caller): Promise<WorkspaceActor> {
    const principal = await this.principals.findByIdentity(caller.user.issuer, caller.user.subject);
    if (principal === undefined) throw new ForbiddenException('Sign in before changing workspaces');
    return { principalId: principal.id, name: principal.name };
  }
}
