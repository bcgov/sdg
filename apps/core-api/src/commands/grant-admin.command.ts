import { parseArgs } from 'node:util';

import type { RoleAssignmentsService, RoleChangeResult } from '../authz/role-assignments.service.js';
import type { Database } from '../database/database.module.js';
import { findConsolePrincipalsByEmail, listConsolePrincipals, type ConsolePrincipal } from './console-principals.js';
import { errorMessage } from './entrypoint.js';

export const USAGE = String.raw`Usage:
  grant-admin --email <email> --operator <IDIR username> --reason <text>
  grant-admin --list
  grant-admin --help

Grants console admin to the one console principal (someone who has signed in to the console at least once) whose
console identity has this email, through core-api's own history-first grant (R10). The history row records actor kind
"bootstrap", the operator's IDIR username and the reason. Meant for an environment's first admin: grant the others
on their person page in the console (Users).

  --email     the person's email, as on their IDIR sign-in (case-insensitive)
  --operator  your IDIR username, recorded as the actor (required)
  --reason    why, recorded in the history (required)
  --list      print every console principal (tab-separated) with their last console sign-in and whether they hold admin

Exit codes: 0 granted or already an admin (no change); 2 bad arguments; 1 anything else (no or several matching
principals, OpenFGA unavailable or refusing, another change in progress), nothing confirmed.

In an OpenShift namespace, run it in a running core-api pod's core-api container, which has the database and OpenFGA
settings (the Vault agent's env file holds the OpenFGA key):
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/grant-admin.js --list
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/grant-admin.js \
    --email <email> --operator <IDIR username> --reason "<why>"
Locally: scripts/dev-grant-admin.sh.`;

export interface GrantAdminDeps {
  db: Database;
  roles: RoleAssignmentsService;
  out: (line: string) => void;
  err: (line: string) => void;
}

export type Parsed =
  | { mode: 'help' }
  | { mode: 'list' }
  | { mode: 'grant'; email: string; operator: string; reason: string }
  | { mode: 'invalid'; problem: string };

const options = {
  email: { type: 'string' },
  operator: { type: 'string' },
  reason: { type: 'string' },
  list: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

/** Reads the arguments; a blank value counts as missing. */
export function parseGrantAdminArgs(argv: readonly string[]): Parsed {
  let values;
  try {
    ({ values } = parseArgs({ args: [...argv], options, strict: true, allowPositionals: false }));
  } catch (error) {
    return { mode: 'invalid', problem: errorMessage(error) };
  }
  if (values.help) return { mode: 'help' };
  if (values.list) return { mode: 'list' };
  const [email, operator, reason] = [values.email, values.operator, values.reason].map((value) => value?.trim() ?? '');
  const missing = Object.entries({ email, operator, reason }).flatMap(([name, value]) => (value ? [] : `--${name}`));
  if (!email || !operator || !reason) {
    return { mode: 'invalid', problem: `Missing ${missing.join(', ')}` };
  }
  return { mode: 'grant', email, operator, reason };
}

const describe = ({ id, name, email }: ConsolePrincipal): string => `${name} <${email ?? 'no email'}> (${id})`;

/** `--help` and bad arguments, which need no database or OpenFGA. */
export type ContextFree = Extract<Parsed, { mode: 'help' | 'invalid' }>;

export const isContextFree = (parsed: Parsed): parsed is ContextFree =>
  parsed.mode === 'help' || parsed.mode === 'invalid';

/** Prints the usage, to stdout for `--help` (exit 0), to stderr after an argument error (exit 2). */
export function answerContextFree(parsed: ContextFree, { out, err }: Pick<GrantAdminDeps, 'out' | 'err'>): number {
  if (parsed.mode === 'help') {
    out(USAGE);
    return 0;
  }
  err(`grant-admin: ${parsed.problem}\n\n${USAGE}`);
  return 2;
}

/** Runs the command; resolves to its exit code. */
export async function runGrantAdmin(argv: readonly string[], deps: GrantAdminDeps): Promise<number> {
  const parsed = parseGrantAdminArgs(argv);
  if (isContextFree(parsed)) return answerContextFree(parsed, deps);
  return parsed.mode === 'list' ? list(deps) : grant(parsed, deps);
}

/** The --list `admin` column: yes or no, or unknown when OpenFGA couldn't be read. */
function adminColumn(admins: ReadonlySet<string> | null, principalId: string): string {
  if (!admins) return 'unknown';
  return admins.has(principalId) ? 'yes' : 'no';
}

async function list({ db, roles, out, err }: GrantAdminDeps): Promise<number> {
  const [people, holders] = await Promise.all([listConsolePrincipals(db), roles.holders('console-admin')]);
  const admins = holders.status === 'ok' ? new Set(holders.principalIds) : null;
  out('principal_id\temail\tname\tlast_console_sign_in\tadmin');
  for (const person of people) {
    const admin = adminColumn(admins, person.id);
    out([person.id, person.email ?? '', person.name, person.lastConsoleSignIn?.toISOString() ?? '', admin].join('\t'));
  }
  if (admins) return 0;
  err('grant-admin: OpenFGA is unavailable, so who holds admin is unknown');
  return 1;
}

async function grant(
  { email, operator, reason }: { email: string; operator: string; reason: string },
  { db, roles, out, err }: GrantAdminDeps,
): Promise<number> {
  const matches = await findConsolePrincipalsByEmail(db, email);
  const [person] = matches;
  if (!person) {
    err(
      `grant-admin: No console principal has the email ${email}. They must sign in to the console once (they are refused) before they can be granted admin; --list shows who has.`,
    );
    return 1;
  }
  if (matches.length > 1) {
    err(
      `grant-admin: ${matches.length} console principals have the email ${email}, so it names nobody: ${matches.map(describe).join(', ')}. Nothing changed.`,
    );
    return 1;
  }

  const holders = await roles.holders('console-admin');
  const others = holders.status === 'ok' ? holders.principalIds.filter((id) => id !== person.id).length : 0;
  if (others > 0) {
    err(
      `grant-admin: warning: ${others} other console admin${others === 1 ? ' already exists' : 's already exist'}; the bootstrap is for an environment's first admin, the console's admin page for the rest.`,
    );
  }

  const result = await roles.grant({
    role: 'console-admin',
    principalId: person.id,
    actor: { kind: 'bootstrap', operator },
    reason,
  });
  return report(result, person, { out, err });
}

function report(
  result: RoleChangeResult,
  person: ConsolePrincipal,
  { out, err }: Pick<GrantAdminDeps, 'out' | 'err'>,
): number {
  if (result.outcome === 'changed') {
    out(`Granted console admin to ${describe(person)}; history event ${result.event.id}.`);
    return 0;
  }
  if (result.outcome === 'unchanged') {
    out(`No change: ${describe(person)} already holds console admin. No history row written.`);
    return 0;
  }
  err(`grant-admin: ${failure(result, person)}`);
  return 1;
}

function failure(
  result: Exclude<RoleChangeResult, { outcome: 'changed' | 'unchanged' }>,
  person: ConsolePrincipal,
): string {
  if (result.outcome === 'in-progress') {
    return 'Another console admin change is still in progress. Nothing changed; try again shortly.';
  }
  if (result.outcome === 'refused') return `Refused (${result.reason}). Nothing changed.`;
  if (result.outcome === 'not-found') return `Principal ${person.id} no longer exists. Nothing changed.`;
  if (result.outcome === 'failed') {
    return 'OpenFGA refused the write. The history row is marked failed; the grant is saved and waits for the sync job.';
  }
  if (result.outcome === 'pending') {
    return 'The grant is saved, but OpenFGA has not confirmed it yet (or authz-setup has not recorded its store). It takes effect once OpenFGA applies it: run again in a minute, or let the sync job push it.';
  }
  return 'OpenFGA is unavailable (or authz-setup has not recorded its store), or did not confirm the write. The grant is not confirmed: run again in a minute, once OpenFGA answers; that settles any unconfirmed row first.';
}
