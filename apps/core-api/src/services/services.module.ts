import { Module } from '@nestjs/common';

import { PrincipalsModule } from '../principals/principals.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ServiceDraftsService } from './service-drafts.service.js';
import { ServicesConsoleController } from './services.console.controller.js';

/** Services: a workspace's members read them, its editors and admins write them. */
@Module({
  imports: [PrincipalsModule, WorkspacesModule],
  controllers: [ServicesConsoleController],
  providers: [ServiceDraftsService],
})
export class ServicesModule {}
