import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  type HttpException,
  Inject,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Put,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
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
import { InjectDatabase, type Database } from '../database/database.module.js';
import { PrincipalsService } from '../principals/principals.service.js';
import { listAdmins } from './admins.query.js';
import {
  adminListQuerySchema,
  adminPageSchema,
  roleChangeBodySchema,
  roleChangeResponseSchema,
  type AdminListQuery,
  type AdminPage,
  type RoleChangeBody,
  type RoleChangeResponse,
} from './authz.schemas.js';
import { RoleAssignmentsService, type RoleActor, type RoleChangeResult } from './role-assignments.service.js';
import { AUTHZ_UNAVAILABLE_MESSAGE } from './roles.js';

const principalIdParam = { schema: z.uuid() };

/** A refusal in Nest's error shape plus the machine-readable `reason` console-web reads (KTD10). */
function refusal(statusCode: 403 | 409 | 500, reason: string, message: string): HttpException {
  if (statusCode === 403) return new ForbiddenException({ statusCode, error: 'Forbidden', message, reason });
  if (statusCode === 409) return new ConflictException({ statusCode, error: 'Conflict', message, reason });
  return new InternalServerErrorException({ statusCode, error: 'Internal Server Error', message, reason });
}

type Unchanging = Exclude<RoleChangeResult, { outcome: 'changed' } | { outcome: 'unchanged' }>;

/** The exception a grant or revoke that changed nothing and wasn't a no-op answers with (KTD10). */
function refusalOf(result: Unchanging): HttpException {
  switch (result.outcome) {
    case 'refused':
      if (result.reason === 'self-revoke') return refusal(403, result.reason, 'You cannot revoke your own admin');
      if (result.reason === 'last-admin') return refusal(403, result.reason, 'The last admin cannot be revoked');
      if (result.reason === 'actor-role-required') {
        return refusal(403, result.reason, 'You no longer hold console admin, so you cannot change admins');
      }
      return refusal(409, result.reason, 'Only a person who has signed in to the console can be granted admin');
    case 'in-progress':
      return refusal(409, 'change-in-progress', 'Another change to console admin is in progress; try again');
    case 'not-found':
      return new NotFoundException('No such principal');
    case 'failed':
      return refusal(500, 'role-change-failed', 'OpenFGA refused the change; it is saved and waits to be applied');
    default: // 'pending' (saved, not yet in OpenFGA) or 'unavailable'
      return new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
  }
}

/** A grant or revoke's result as this API answers it (KTD10). */
export function answer(result: RoleChangeResult): RoleChangeResponse {
  if (result.outcome === 'changed') return { changed: true, event: result.event };
  if (result.outcome === 'unchanged') return { changed: false };
  throw refusalOf(result);
}

/**
 * Console admin management (R7, R8, KTD10, KTD13): list the admins, grant and revoke with a reason. Each change records
 * the calling admin's principal and a snapshot of their name.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description:
    'Not an administrator (reason `console-admin-required`), a refused revoke (`self-revoke`, `last-admin`), or an admin whose own removal is pending (`actor-role-required`)',
})
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer, or the change is unconfirmed' })
@Controller({ path: 'console/admins', version: '1' })
@UseGuards(PlatformGuard)
export class AdminsConsoleController {
  private readonly roles: RoleAssignmentsService;
  private readonly principals: PrincipalsService;
  private readonly db: Database;

  constructor(
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
    @Inject(PrincipalsService) principals: PrincipalsService,
    @InjectDatabase() db: Database,
  ) {
    this.roles = roles;
    this.principals = principals;
    this.db = db;
  }

  @Get()
  @ApiOkResponse({ description: 'A page of the current console admins', standardSchema: adminPageSchema })
  @ApiBadRequestResponse({ description: 'An unknown sort or order, or a limit outside 1–100' })
  async list(@Query({ schema: adminListQuerySchema }) query: AdminListQuery): Promise<AdminPage> {
    const holders = await this.roles.holders('console-admin');
    if (holders.status !== 'ok') throw new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
    return listAdmins(this.db, holders.principalIds, query);
  }

  @Put(':principalId')
  @ApiOkResponse({
    description: 'Granted (`changed: true` with the history event), or already an admin (`changed: false`)',
    standardSchema: roleChangeResponseSchema,
  })
  @ApiBadRequestResponse({ description: 'A malformed principal id, or a missing or blank reason' })
  @ApiNotFoundResponse({ description: 'No such principal' })
  @ApiConflictResponse({ description: '`not-console-principal` or `change-in-progress`' })
  @ApiInternalServerErrorResponse({ description: '`role-change-failed`: OpenFGA refused the write' })
  async grant(
    @CurrentCaller() caller: Caller,
    @Param('principalId', principalIdParam) principalId: string,
    @Body({ schema: roleChangeBodySchema }) body: RoleChangeBody,
    @Headers('x-request-id') requestId?: string,
  ): Promise<RoleChangeResponse> {
    const actor = await this.actorOf(caller);
    return answer(
      await this.roles.grant({ role: 'console-admin', principalId, actor, reason: body.reason, requestId }),
    );
  }

  @Delete(':principalId')
  @ApiOkResponse({
    description: 'Revoked (`changed: true` with the history event), or not an admin (`changed: false`)',
    standardSchema: roleChangeResponseSchema,
  })
  @ApiBadRequestResponse({ description: 'A malformed principal id, or a missing or blank reason' })
  @ApiNotFoundResponse({ description: 'No such principal' })
  @ApiConflictResponse({ description: '`change-in-progress`' })
  @ApiInternalServerErrorResponse({ description: '`role-change-failed`: OpenFGA refused the delete' })
  @HttpCode(200)
  async revoke(
    @CurrentCaller() caller: Caller,
    @Param('principalId', principalIdParam) principalId: string,
    @Body({ schema: roleChangeBodySchema }) body: RoleChangeBody,
    @Headers('x-request-id') requestId?: string,
  ): Promise<RoleChangeResponse> {
    const actor = await this.actorOf(caller);
    return answer(
      await this.roles.revoke({ role: 'console-admin', principalId, actor, reason: body.reason, requestId }),
    );
  }

  /** The calling admin with a snapshot of their name. PlatformGuard has already found their principal. */
  private async actorOf(caller: Caller): Promise<RoleActor> {
    const principal = await this.principals.findByIdentity(caller.user.issuer, caller.user.subject);
    if (principal === undefined) throw new ForbiddenException('Sign in before changing console admins');
    return { kind: 'principal', principalId: principal.id, name: principal.name };
  }
}
