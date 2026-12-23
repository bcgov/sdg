import { getDrizzleToken } from '@nestjs/drizzle';

import { AUTHZ_CLIENT } from './authz/authz-client.token.js';
import type { AuthzClient } from './authz/openfga.client.js';
import { answerCopyArgs, parseCopyArgs, runAuthzCopy } from './commands/authz-copy.command.js';
import { consoleIo, errorMessage, exitOnUnhandledRejection } from './commands/entrypoint.js';
import type { Database } from './database/database.module.js';

const PREFIX = 'core-api authz-copy';
exitOnUnhandledRejection(PREFIX);

/** Runs the copy. The command module is imported only here: loading it validates the environment. */
async function run(): Promise<number> {
  const { withCommandContext } = await import('./commands/command.module.js');
  return withCommandContext((context) =>
    runAuthzCopy({
      db: context.get<string, Database>(getDrizzleToken()),
      client: context.get<symbol, AuthzClient>(AUTHZ_CLIENT),
      ...consoleIo,
    }),
  );
}

try {
  const args = parseCopyArgs(process.argv.slice(2));
  // --help and argument errors answer without a database or OpenFGA (or their settings).
  process.exitCode = args.mode === 'run' ? await run() : answerCopyArgs(args, consoleIo);
} catch (error) {
  console.error(`${PREFIX}: ${errorMessage(error)}`);
  process.exitCode = 1;
}
