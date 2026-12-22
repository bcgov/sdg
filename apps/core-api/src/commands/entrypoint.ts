// Shared by the command entry points (authz-setup, authz-reconcile, grant-admin). Never imports command.module: loading
// that validates the environment, and --help must answer without settings.

/** An error's message, or the thrown value as a string. */
export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Exits 1 on an unhandled rejection, logging it under the command's prefix. */
export function exitOnUnhandledRejection(prefix: string): void {
  process.on('unhandledRejection', (reason) => {
    console.error(`${prefix}: unhandled rejection`, errorMessage(reason));
    process.exit(1);
  });
}

/** Lines to stdout and stderr. */
export const consoleIo = { out: (line: string) => console.log(line), err: (line: string) => console.error(line) };
