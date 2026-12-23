import { Module } from '@nestjs/common';

import { PrincipalsModule } from '../principals/principals.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ServiceDraftsService } from './service-drafts.service.js';
import { ServiceLifecycleConsoleController } from './service-lifecycle.console.controller.js';
import { ServiceLifecycleService } from './service-lifecycle.service.js';
import { ServicesConsoleController } from './services.console.controller.js';
import { ServicesSharedController } from './services.shared.controller.js';

/** Services: a workspace's members read them, its editors and admins write them, its admins publish them for anyone. */
@Module({
  imports: [PrincipalsModule, WorkspacesModule],
  controllers: [ServicesConsoleController, ServiceLifecycleConsoleController, ServicesSharedController],
  providers: [ServiceDraftsService, ServiceLifecycleService],
})
export class ServicesModule {}
