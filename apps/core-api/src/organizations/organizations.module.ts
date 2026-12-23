import { Module } from '@nestjs/common';

import { OrganizationsConsoleController } from './organizations.console.controller.js';
import { OrganizationsService } from './organizations.service.js';

/** The organizations services name: console staff read them, platform admins change them. */
@Module({ controllers: [OrganizationsConsoleController], providers: [OrganizationsService] })
export class OrganizationsModule {}
