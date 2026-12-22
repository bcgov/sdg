import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { PlatformGuard } from '../auth/audience.guards.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { roleHistoryPageSchema, roleHistoryQuerySchema, type RoleHistoryQueryInput } from './authz.schemas.js';
import { readRoleHistory, type RoleHistoryPage } from './role-history.query.js';

/**
 * Every grant and revoke of a role, newest first, as a cursor list (R17), optionally for one person (R18). Includes
 * the system's sign-in grants, the bootstrap command's and workspace role changes with the workspace's name (R22);
 * changes saved but not yet in OpenFGA show as `unconfirmed`.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Not an administrator' })
@Controller({ path: 'console/role-history', version: '1' })
@UseGuards(PlatformGuard)
export class RoleHistoryConsoleController {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  @Get()
  @ApiOkResponse({ description: 'Every grant and revoke, newest first', standardSchema: roleHistoryPageSchema })
  @ApiBadRequestResponse({
    description: 'A malformed principal id, a limit outside 1–100, a malformed cursor, or both before and after',
  })
  history(@Query({ schema: roleHistoryQuerySchema }) query: RoleHistoryQueryInput): Promise<RoleHistoryPage> {
    return readRoleHistory(this.db, query);
  }
}
