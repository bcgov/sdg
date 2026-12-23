import { Module } from '@nestjs/common';
import { HealthModule, LoggingModule } from '@repo/server-core/nestjs';

import { AuthModule } from './auth/auth.module.js';
import { AuthzConsoleModule } from './authz/authz-console.module.js';
import { AuthzModule } from './authz/authz.module.js';
import { CodeListsModule } from './code-lists/code-lists.module.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { FeatureFlagsModule } from './feature-flags/feature-flags.module.js';
import { readiness } from './health/readiness.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PrincipalsModule } from './principals/principals.module.js';
import { ProfileModule } from './profile/profile.module.js';
import { RegistryModule } from './registry/registry.module.js';
import { ServicesModule } from './services/services.module.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

/** Routes served outside /api (configureApp's `unprefixed`): the BFF-only /internal/*, never forwarded. */
export const UNPREFIXED_ROUTES: readonly string[] = ['internal/{*path}'];

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    DatabaseModule,
    AuthzModule,
    AuthModule,
    PrincipalsModule,
    ProfileModule,
    RegistryModule,
    FeatureFlagsModule,
    AuthzConsoleModule,
    WorkspacesModule,
    CodeListsModule,
    OrganizationsModule,
    ServicesModule,
    HealthModule.forRootAsync(readiness),
  ],
})
export class AppModule {}
