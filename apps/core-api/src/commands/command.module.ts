import { Logger, Module, type INestApplicationContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';

import { AuthzModule } from '../authz/authz.module.js';
import { validateAuthzSetupEnv } from '../config/env.js';
import { DatabaseModule } from '../database/database.module.js';

/**
 * The slim application context core-api's one-off commands run in (KTD14): validated config, the `core` database and
 * the global `AuthzModule` (`AUTHZ_CLIENT`, `RoleAssignmentsService`), with no HTTP server, guards or Keycloak. It
 * needs only `DATABASE_URL` and `OPENFGA_*` (the `authz-setup` env), so a command runs with core-api's full
 * environment in the pod or with just those keys locally.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateAuthzSetupEnv }),
    DatabaseModule,
    AuthzModule,
  ],
})
export class CommandModule {}

/**
 * Boots `CommandModule`, runs `command` with its context and closes the context (and so the database pool) whatever
 * happens. Nest's own logging is limited to warnings and errors, so the command's output stays its own.
 */
export async function withCommandContext<T>(command: (context: INestApplicationContext) => Promise<T>): Promise<T> {
  Logger.overrideLogger(['error', 'warn']);
  const context = await NestFactory.createApplicationContext(CommandModule);
  try {
    return await command(context);
  } finally {
    await context.close();
  }
}
