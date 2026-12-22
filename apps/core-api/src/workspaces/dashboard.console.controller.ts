import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { identities, workspaces } from '@repo/database';
import { isNotNull, sql } from 'drizzle-orm';

import { PlatformGuard } from '../auth/audience.guards.js';
import { readRoleHistory } from '../authz/role-history.query.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { dashboardSchema, type Dashboard } from './workspaces.schemas.js';

/** How many of the latest role changes the dashboard shows (R33). */
export const DASHBOARD_ROLE_CHANGES = 10;

/**
 * Platform › Dashboard (R33): how many workspaces are active and archived, how many people have signed in to the
 * console, and the latest role changes from the role history.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Not a console admin (`platform-admin-required`)' })
@Controller({ path: 'console/dashboard', version: '1' })
@UseGuards(PlatformGuard)
export class DashboardConsoleController {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  @Get()
  @ApiOkResponse({ description: 'Counts and the latest role changes', standardSchema: dashboardSchema })
  async dashboard(): Promise<Dashboard> {
    const [statuses, [consoleUsers], history] = await Promise.all([
      this.db
        .select({ status: workspaces.status, count: sql<number>`count(*)::int` })
        .from(workspaces)
        .groupBy(workspaces.status),
      this.db
        .select({ count: sql<number>`count(distinct ${identities.principalId})::int` })
        .from(identities)
        .where(isNotNull(identities.consoleSignedInAt)),
      readRoleHistory(this.db, { limit: DASHBOARD_ROLE_CHANGES }),
    ]);
    const count = (status: string) => statuses.find((row) => row.status === status)?.count ?? 0;
    return {
      workspaces: { active: count('active'), archived: count('archived') },
      consoleUsers: consoleUsers?.count ?? 0,
      recentRoleChanges: history.items,
    };
  }
}
