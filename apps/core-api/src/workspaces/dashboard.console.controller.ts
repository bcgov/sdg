import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { identities, workspaces } from '@repo/database';
import { type AnyColumn, sql } from 'drizzle-orm';

import { PlatformGuard } from '../auth/audience.guards.js';
import { readRoleHistory } from '../authz/role-history.query.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { dashboardSchema, type Dashboard } from './workspaces.schemas.js';

/** How many of the latest role changes the dashboard shows. */
export const DASHBOARD_ROLE_CHANGES = 10;

/** How many people have a value in `signedInAt`: a person with several identities counts once. */
const peopleWith = (signedInAt: AnyColumn) =>
  sql<number>`(count(distinct ${identities.principalId}) filter (where ${signedInAt} is not null))::int`;

/**
 * Platform › Dashboard: how many workspaces are active and archived, how many people have signed in to the
 * console and to the portal, and the latest role changes from the role history.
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
    const [statuses, [people], history] = await Promise.all([
      this.db
        .select({ status: workspaces.status, count: sql<number>`count(*)::int` })
        .from(workspaces)
        .groupBy(workspaces.status),
      this.db
        .select({ console: peopleWith(identities.consoleSignedInAt), portal: peopleWith(identities.portalSignedInAt) })
        .from(identities),
      readRoleHistory(this.db, { limit: DASHBOARD_ROLE_CHANGES }),
    ]);
    const count = (status: string) => statuses.find((row) => row.status === status)?.count ?? 0;
    return {
      workspaces: { active: count('active'), archived: count('archived') },
      consoleUsers: people?.console ?? 0,
      portalUsers: people?.portal ?? 0,
      recentRoleChanges: history.items,
    };
  }
}
