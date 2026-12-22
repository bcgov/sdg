import { Module } from '@nestjs/common';

import { PrincipalsModule } from '../principals/principals.module.js';
import { AdminsConsoleController } from './admins.console.controller.js';
import { RoleHistoryConsoleController } from './role-history.console.controller.js';

/**
 * The console's role routes (KTD13): admin management and the role history. Separate from the global `AuthzModule`,
 * which the commands' slim context also loads, so that context stays free of HTTP controllers.
 */
@Module({
  imports: [PrincipalsModule],
  controllers: [AdminsConsoleController, RoleHistoryConsoleController],
})
export class AuthzConsoleModule {}
