import { getDrizzleToken } from '@nestjs/drizzle';

import { AUTHZ_CLIENT } from './authz/authz-client.token.js';
import type { AuthzClient } from './authz/openfga.client.js';
import { answerArgs, parseReconcileArgs, runReconcile } from './authz/reconcile.js';
import type { RepairOptions } from './authz/sync-repair.js';
import { consoleIo, errorMessage, exitOnUnhandledRejection } from './commands/entrypoint.js';
import type { Database } from './database/database.module.js';

const PREFIX = 'core-api authz-reconcile';
exitOnUnhandledRejection(PREFIX);

/** Runs the comparison or repair. The command module is imported only here: loading it validates the environment. */
async function run(repair: RepairOptions | null): Promise<number> {
  const { withCommandContext } = await import('./commands/command.module.js');
  return withCommandContext((context) =>
    runReconcile(
      {
        db: context.get<string, Database>(getDrizzleToken()),
        client: context.get<symbol, AuthzClient>(AUTHZ_CLIENT),
        ...consoleIo,
      },
      repair,
    ),
  );
}

try {
  const args = parseReconcileArgs(process.argv.slice(2));
  // --help and argument errors answer without a database or OpenFGA (or their settings).
  process.exitCode = args.mode === 'run' ? await run(args.repair) : answerArgs(args, consoleIo);
} catch (error) {
  console.error(`${PREFIX}: ${errorMessage(error)}`);
  process.exitCode = 1;
}
