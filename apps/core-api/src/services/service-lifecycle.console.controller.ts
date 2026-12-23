import { Body, Controller, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { PlatformGuard } from '../auth/audience.guards.js';
import type { Caller } from '../auth/caller.js';
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { WorkspaceEditGuard, WorkspaceManageGuard } from '../workspaces/workspace.guard.js';
import { workspaceIdParam } from '../workspaces/workspaces.schemas.js';
import { actorOf } from './service-actor.js';
import { ServiceLifecycleService } from './service-lifecycle.service.js';
import {
  consoleServiceSchema,
  moveServiceBodySchema,
  openVersionSchema,
  returnBodySchema,
  serviceIdParam,
  type ConsoleService,
  type MoveServiceBody,
  type OpenVersion,
  type ReturnBody,
} from './services.schemas.js';

/**
 * A service's steps through review and publishing: editors and admins submit and withdraw it, admins return, publish
 * and unpublish it, and console admins move it to another workspace (R15 to R20, R26).
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description:
    'Refused by the console gate, not a console admin (`platform-admin-required`), or refused on the workspace (`workspace-archived`, `workspace-not-member`, `workspace-role-insufficient`)',
})
@ApiNotFoundResponse({ description: 'No such workspace, or no such service in it' })
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/workspaces/:workspaceId/services/:serviceId', version: '1' })
export class ServiceLifecycleConsoleController {
  private readonly lifecycle: ServiceLifecycleService;
  private readonly principals: PrincipalsService;

  constructor(
    @Inject(ServiceLifecycleService) lifecycle: ServiceLifecycleService,
    @Inject(PrincipalsService) principals: PrincipalsService,
  ) {
    this.lifecycle = lifecycle;
    this.principals = principals;
  }

  @Post('submit')
  @UseGuards(WorkspaceEditGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The service, in review', standardSchema: consoleServiceSchema })
  @ApiBadRequestResponse({ description: '`service-incomplete`, with the properties to fill in as `missing`' })
  @ApiConflictResponse({ description: '`draft-changed` or `service-in-review`' })
  async submit(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: openVersionSchema }) at: OpenVersion,
  ): Promise<ConsoleService> {
    return this.lifecycle.submit(workspaceId, serviceId, at, await actorOf(this.principals, caller));
  }

  @Post('withdraw')
  @UseGuards(WorkspaceEditGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The service, its version a draft again', standardSchema: consoleServiceSchema })
  @ApiConflictResponse({ description: '`draft-changed` or `service-not-in-review`' })
  async withdraw(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: openVersionSchema }) at: OpenVersion,
  ): Promise<ConsoleService> {
    return this.lifecycle.withdraw(workspaceId, serviceId, at, await actorOf(this.principals, caller));
  }

  @Post('return')
  @UseGuards(WorkspaceManageGuard)
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The service, its version a draft with the comment',
    standardSchema: consoleServiceSchema,
  })
  @ApiBadRequestResponse({ description: 'A missing or too long comment' })
  @ApiConflictResponse({ description: '`draft-changed` or `service-not-in-review`' })
  async return(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: returnBodySchema }) body: ReturnBody,
  ): Promise<ConsoleService> {
    return this.lifecycle.return(workspaceId, serviceId, body, await actorOf(this.principals, caller));
  }

  @Post('publish')
  @UseGuards(WorkspaceManageGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The service, on the portal', standardSchema: consoleServiceSchema })
  @ApiBadRequestResponse({ description: '`service-incomplete`, with the properties to fill in as `missing`' })
  @ApiConflictResponse({ description: '`draft-changed`' })
  async publish(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: openVersionSchema }) at: OpenVersion,
  ): Promise<ConsoleService> {
    return this.lifecycle.publish(workspaceId, serviceId, at, await actorOf(this.principals, caller));
  }

  @Post('republish')
  @UseGuards(WorkspaceManageGuard)
  @HttpCode(200)
  @ApiOkResponse({
    description: 'The service, its latest published version on the portal again',
    standardSchema: consoleServiceSchema,
  })
  @ApiConflictResponse({ description: '`not-publishable`: it was never published' })
  async republish(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
  ): Promise<ConsoleService> {
    return this.lifecycle.setStatus(workspaceId, serviceId, 'published', await actorOf(this.principals, caller));
  }

  @Post('unpublish')
  @UseGuards(WorkspaceManageGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The service, off the portal', standardSchema: consoleServiceSchema })
  async unpublish(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
  ): Promise<ConsoleService> {
    return this.lifecycle.setStatus(workspaceId, serviceId, 'unpublished', await actorOf(this.principals, caller));
  }

  @Post('move')
  @UseGuards(PlatformGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The service, in the other workspace', standardSchema: consoleServiceSchema })
  @ApiBadRequestResponse({ description: 'A missing or malformed workspace id' })
  @ApiConflictResponse({ description: '`destination-archived`' })
  async move(
    @CurrentCaller() caller: Caller,
    @Param('workspaceId', workspaceIdParam) workspaceId: string,
    @Param('serviceId', serviceIdParam) serviceId: string,
    @Body({ schema: moveServiceBodySchema }) body: MoveServiceBody,
  ): Promise<ConsoleService> {
    return this.lifecycle.move(workspaceId, serviceId, body.workspaceId, await actorOf(this.principals, caller));
  }
}
