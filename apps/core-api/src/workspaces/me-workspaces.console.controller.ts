import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { workspaceMembers, workspaces } from '@repo/database';
import { and, asc, eq, sql } from 'drizzle-orm';

import { ConsoleGuard } from '../auth/audience.guards.js';
import type { Caller } from '../auth/caller.js';
import { ConsoleGate } from '../auth/console-gate.js';
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { myWorkspacesSchema, type MyWorkspaces } from './workspaces.schemas.js';

/**
 * The console shell's one query (R23, KTD20): whether the caller is a platform admin, and the active workspaces where
 * they hold an active role, each with their effective role. A console admin acts as admin everywhere (R19), so their
 * role is `admin` with `viaPlatform`, whatever they hold. Archived workspaces leave the list (R15).
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Refused by the console gate' })
@Controller({ path: 'console/me/workspaces', version: '1' })
@UseGuards(ConsoleGuard)
export class MeWorkspacesConsoleController {
  private readonly gate: ConsoleGate;
  private readonly db: Database;

  constructor(@Inject(ConsoleGate) gate: ConsoleGate, @InjectDatabase() db: Database) {
    this.gate = gate;
    this.db = db;
  }

  @Get()
  @ApiOkResponse({
    description: "The caller's workspaces and platform admin status",
    standardSchema: myWorkspacesSchema,
  })
  async mine(@CurrentCaller() caller: Caller): Promise<MyWorkspaces> {
    const { principalId, platformAdmin } = await this.gate.admitted(caller);
    const rows = await this.db
      .select({ id: workspaces.id, name: workspaces.name, memberRole: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.principalId, principalId),
          eq(workspaceMembers.state, 'active'),
          eq(workspaces.status, 'active'),
        ),
      )
      .orderBy(asc(sql`lower(${workspaces.name})`), asc(workspaces.id));
    return {
      isPlatformAdmin: platformAdmin,
      workspaces: rows.map(({ id, name, memberRole }) => ({
        id,
        name,
        role: platformAdmin ? 'admin' : memberRole,
        viaPlatform: platformAdmin,
        memberRole,
      })),
    };
  }
}
