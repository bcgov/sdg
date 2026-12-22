import { Module } from '@nestjs/common';

import { PrincipalsModule } from '../principals/principals.module.js';
import { DashboardConsoleController } from './dashboard.console.controller.js';
import { MeWorkspacesConsoleController } from './me-workspaces.console.controller.js';
import { WorkspaceManageGuard, WorkspaceViewGuard } from './workspace.guard.js';
import { WorkspacesConsoleController } from './workspaces.console.controller.js';
import { WorkspacesService } from './workspaces.service.js';

/** Workspaces (KTD17): the platform routes, the workspace routes behind `WorkspaceGuard`, the shell's query. */
@Module({
  imports: [PrincipalsModule],
  controllers: [WorkspacesConsoleController, DashboardConsoleController, MeWorkspacesConsoleController],
  providers: [WorkspacesService, WorkspaceViewGuard, WorkspaceManageGuard],
  exports: [WorkspacesService, WorkspaceViewGuard, WorkspaceManageGuard],
})
export class WorkspacesModule {}
