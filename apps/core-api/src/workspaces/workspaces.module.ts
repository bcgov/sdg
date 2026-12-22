import { Module } from '@nestjs/common';

import { PrincipalsModule } from '../principals/principals.module.js';
import { DashboardConsoleController } from './dashboard.console.controller.js';
import { MeWorkspacesConsoleController } from './me-workspaces.console.controller.js';
import { MembersConsoleController } from './members/members.console.controller.js';
import { MembersService } from './members/members.service.js';
import { WorkspaceManageGuard, WorkspaceViewGuard } from './workspace.guard.js';
import { WorkspacesConsoleController } from './workspaces.console.controller.js';
import { WorkspacesService } from './workspaces.service.js';

/** Workspaces (KTD17): the platform routes, the workspace and member routes behind `WorkspaceGuard`, the shell's query. */
@Module({
  imports: [PrincipalsModule],
  controllers: [
    WorkspacesConsoleController,
    MembersConsoleController,
    DashboardConsoleController,
    MeWorkspacesConsoleController,
  ],
  providers: [WorkspacesService, MembersService, WorkspaceViewGuard, WorkspaceManageGuard],
  exports: [WorkspacesService, WorkspaceViewGuard, WorkspaceManageGuard],
})
export class WorkspacesModule {}
