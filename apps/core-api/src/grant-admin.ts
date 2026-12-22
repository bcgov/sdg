import { getDrizzleToken } from '@nestjs/drizzle';

import { RoleAssignmentsService } from './authz/role-assignments.service.js';
import {
  answerContextFree,
  isContextFree,
  parseGrantAdminArgs,
  runGrantAdmin,
} from './commands/grant-admin.command.js';
import type { Database } from './database/database.module.js';

// Grants an environment's first console admin (R10, KTD14): `node dist/grant-admin.js --help`. Runs core-api's own
// history-first grant in the slim command context; prints no settings or secrets. Exit codes are runGrantAdmin's.

const PREFIX = 'core-api grant-admin';
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

process.on('unhandledRejection', (reason) => {
  console.error(`${PREFIX}: unhandled rejection`, message(reason));
  process.exit(1);
});

const argv = process.argv.slice(2);
const io = { out: (line: string) => console.log(line), err: (line: string) => console.error(line) };

/** Runs the grant or --list. The command module is imported only here: loading it validates the environment. */
async function run(): Promise<number> {
  const { withCommandContext } = await import('./commands/command.module.js');
  return withCommandContext((context) =>
    runGrantAdmin(argv, {
      db: context.get<string, Database>(getDrizzleToken()),
      roles: context.get(RoleAssignmentsService),
      ...io,
    }),
  );
}

try {
  const parsed = parseGrantAdminArgs(argv);
  // --help and argument errors answer without a database or OpenFGA (or their settings).
  process.exitCode = isContextFree(parsed) ? answerContextFree(parsed, io) : await run();
} catch (error) {
  console.error(`${PREFIX}: ${message(error)}`);
  process.exitCode = 1;
}
