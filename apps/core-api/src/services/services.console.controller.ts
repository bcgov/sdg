import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import type { Caller } from '../auth/caller.js';
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { WorkspaceEditGuard, WorkspaceViewGuard } from '../workspaces/workspace.guard.js';
import { workspaceIdParam } from '../workspaces/workspaces.schemas.js';
import { actorOf } from './service-actor.js';
import { serviceContentInputSchema, type ServiceContentBody } from './service-content.schemas.js';
import { ServiceDraftsService } from './service-drafts.service.js';
import {
  consoleServiceSchema,
  createServiceBodySchema,
  openVersionQuerySchema,
  saveDraftBodySchema,
  serviceHistoryPageSchema,
  serviceHistoryQuerySchema,
  serviceIdParam,
  serviceListQuerySchema,
  servicePageSchema,
  serviceVersionSchema,
  versionIdParam,
  type ConsoleService,
  type CreateServiceBody,
  type OpenVersion,
  type ServiceHistoryPage,
  type ServiceHistoryQuery,
  type ServiceListQuery,
  type ServicePage,
  type ServiceVersionView,
} from './services.schemas.js';

/** A workspace's services: its members read them, drafts included; its editors and admins write them (R15, R24). */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description:
    'Refused by the console gate, or on the workspace (`workspace-archived`, `workspace-not-member`, `workspace-role-insufficient`)',
})
@ApiNotFoundResponse({ description: 'No such workspace, or no such service or version in it' })
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/workspaces/:workspaceId/services', version: '1' })
export class ServicesConsoleController {
  private readonly drafts: ServiceDraftsService;
  private readonly principals: PrincipalsService;

  constructor(
    @Inject(ServiceDraftsService) drafts: ServiceDraftsService,
    @Inject(PrincipalsService) principals: PrincipalsService,
  ) {
    this.drafts = drafts;
    this.principals = principals;
  }

  @Get()
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({ description: 'A page of the workspace’s services', standardSchema: servicePageSchema })
  @ApiBadRequestResponse({ description: 'An unknown sort, order or state, or a limit outside 1–100' })
  list(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Query({ schema: serviceListQuerySchema }) query: ServiceListQuery,
  ): Promise<ServicePage> {
    return this.drafts.list(workspaceId, query);
  }

  @Post()
  @UseGuards(WorkspaceEditGuard)
  @ApiCreatedResponse({ description: 'The service, with a draft', standardSchema: consoleServiceSchema })
  @ApiBadRequestResponse({ description: 'A missing or too long name, or anything besides a name' })
  async create(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Body({ schema: createServiceBodySchema }) body: CreateServiceBody,
  ): Promise<ConsoleService> {
    return this.drafts.create(workspaceId, body, await actorOf(this.principals, caller));
  }

  @Get(':serviceId')
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({
    description: 'The service, with its open and latest published versions',
    standardSchema: consoleServiceSchema,
  })
  detail(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
  ): Promise<ConsoleService> {
    return this.drafts.detail(workspaceId, serviceId);
  }

  @Delete(':serviceId')
  @UseGuards(WorkspaceEditGuard)
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Deleted; its history is kept' })
  @ApiBadRequestResponse({ description: 'A missing or malformed version id or revision' })
  @ApiConflictResponse({ description: '`service-was-published` or `draft-changed`' })
  async delete(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Query({ schema: openVersionQuerySchema }) at: OpenVersion,
  ): Promise<void> {
    await this.drafts.delete(workspaceId, serviceId, at, await actorOf(this.principals, caller));
  }

  @Post(':serviceId/draft')
  @UseGuards(WorkspaceEditGuard)
  @ApiCreatedResponse({
    description: 'The service, with a draft copied from its latest published version',
    standardSchema: consoleServiceSchema,
  })
  @ApiConflictResponse({ description: '`draft-exists`' })
  async startDraft(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
  ): Promise<ConsoleService> {
    return this.drafts.startDraft(workspaceId, serviceId, await actorOf(this.principals, caller));
  }

  @Put(':serviceId/draft')
  @UseGuards(WorkspaceEditGuard)
  @ApiOkResponse({
    description: 'The service, its draft replaced and one revision on',
    standardSchema: consoleServiceSchema,
  })
  @ApiBadRequestResponse({
    description:
      'Invalid content, or a newly chosen retired code, retired or unknown organization, or related service never published; each message starts with the path inside `content`',
  })
  @ApiConflictResponse({ description: '`draft-changed` or `service-in-review`' })
  async saveDraft(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: saveDraftBodySchema }) at: OpenVersion,
    @Body('content', { schema: serviceContentInputSchema }) content: ServiceContentBody,
  ): Promise<ConsoleService> {
    return this.drafts.saveDraft(workspaceId, serviceId, at, content, await actorOf(this.principals, caller));
  }

  @Delete(':serviceId/draft')
  @UseGuards(WorkspaceEditGuard)
  @ApiOkResponse({ description: 'The service, without its draft', standardSchema: consoleServiceSchema })
  @ApiBadRequestResponse({ description: 'A missing or malformed version id or revision' })
  @ApiConflictResponse({ description: '`draft-changed`, `service-in-review` or `only-draft`' })
  async discardDraft(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Query({ schema: openVersionQuerySchema }) at: OpenVersion,
  ): Promise<ConsoleService> {
    return this.drafts.discardDraft(workspaceId, serviceId, at, await actorOf(this.principals, caller));
  }

  @Get(':serviceId/history')
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({ description: 'The service’s steps, newest first', standardSchema: serviceHistoryPageSchema })
  @ApiBadRequestResponse({ description: 'A limit outside 1–100, a malformed cursor, or both before and after' })
  history(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Query({ schema: serviceHistoryQuerySchema }) query: ServiceHistoryQuery,
  ): Promise<ServiceHistoryPage> {
    return this.drafts.history(workspaceId, serviceId, query);
  }

  @Get(':serviceId/versions/:versionId')
  @UseGuards(WorkspaceViewGuard)
  @ApiOkResponse({ description: 'One version, whatever its state', standardSchema: serviceVersionSchema })
  version(
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Param('versionId', versionIdParam) versionId: string,
  ): Promise<ServiceVersionView> {
    return this.drafts.version(workspaceId, serviceId, versionId);
  }
}
