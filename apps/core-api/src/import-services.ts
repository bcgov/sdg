import { getDrizzleToken } from '@nestjs/drizzle';

import { consoleIo, errorMessage, exitOnUnhandledRejection } from './commands/entrypoint.js';
import {
  answerContextFree,
  isContextFree,
  parseImportServicesArgs,
  runImportServices,
} from './commands/import-services.command.js';
import type { Database } from './database/database.module.js';

// Imports the portal's former fixed list as drafts: `node dist/import-services.js --help`. Prints no settings or
// secrets. Exit codes are runImportServices's.

const PREFIX = 'core-api import-services';
exitOnUnhandledRejection(PREFIX);

const argv = process.argv.slice(2);

/** Runs the import. The command module is imported only here: loading it validates the environment. */
async function run(): Promise<number> {
  const { withCommandContext } = await import('./commands/command.module.js');
  return withCommandContext((context) =>
    runImportServices(argv, { db: context.get<string, Database>(getDrizzleToken()), ...consoleIo }),
  );
}

try {
  const parsed = parseImportServicesArgs(argv);
  // --help and argument errors answer without a database (or its settings).
  process.exitCode = isContextFree(parsed) ? answerContextFree(parsed, consoleIo) : await run();
} catch (error) {
  console.error(`${PREFIX}: ${errorMessage(error)}`);
  process.exitCode = 1;
}
