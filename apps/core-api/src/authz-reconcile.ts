import { getDrizzleToken } from '@nestjs/drizzle';

import { AUTHZ_CLIENT } from './authz/authz-client.token.js';
import type { AuthzClient } from './authz/openfga.client.js';
import { answerArgs, parseReconcileArgs, runReconcile } from './authz/reconcile.js';
import type { Database } from './database/database.module.js';

// Compares OpenFGA's role tuples with the role history (R16, KTD14): `node dist/authz-reconcile.js --help`. Read-only;
// runs in the slim command context and prints no settings or secrets. Exit codes are runReconcile's and answerArgs's.

const PREFIX = 'core-api authz-reconcile';
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

process.on('unhandledRejection', (reason) => {
  console.error(`${PREFIX}: unhandled rejection`, message(reason));
  process.exit(1);
});

const io = { out: (line: string) => console.log(line), err: (line: string) => console.error(line) };

/** Runs the comparison. The command module is imported only here: loading it validates the environment. */
async function compare(): Promise<number> {
  const { withCommandContext } = await import('./commands/command.module.js');
  return withCommandContext((context) =>
    runReconcile({
      db: context.get<string, Database>(getDrizzleToken()),
      client: context.get<symbol, AuthzClient>(AUTHZ_CLIENT),
      ...io,
    }),
  );
}

try {
  const args = parseReconcileArgs(process.argv.slice(2));
  // --help and argument errors answer without a database or OpenFGA (or their settings).
  process.exitCode = args.mode === 'run' ? await compare() : answerArgs(args, io);
} catch (error) {
  console.error(`${PREFIX}: ${message(error)}`);
  process.exitCode = 1;
}
