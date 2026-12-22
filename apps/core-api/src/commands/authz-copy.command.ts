import { parseArgs } from 'node:util';

import { authzCutover, principalRoles, principals } from '@repo/database';
import { and, eq, inArray } from 'drizzle-orm';

import type { AuthzClient } from '../authz/openfga.client.js';
import { lockKeyOf, lockRoleChange, type Transaction } from '../authz/role-locks.js';
import { CUTOVER_ROLE_NAMES, holdersFilter, principalIdOf, ROLES } from '../authz/roles.js';
import type { Database } from '../database/database.module.js';
import { errorMessage } from './entrypoint.js';

export const USAGE = `Usage:
  authz-copy
  authz-copy --help

The cutover (KTD9, R6): copies OpenFGA's console admin and portal user holders into core.principal_roles, inserting
each missing row as active and synced and never deleting one, then reads OpenFGA again and records the role's cutover
in core.authz_cutover only when the active rows and OpenFGA's holders are the same principals. From then on the
tables decide that role, and the sync job may remove its drift. A role already recorded is left alone, so re-running
it is safe: run it again until every role is recorded.

Prints, per role, the rows copied and the outcome; when the two differ, one tab-separated line per principal
(only-in-openfga, only-in-table or not-a-principal). A pending removal keeps its holder in OpenFGA until the sync job
pushes it, so the role matches on a later run.

Exit codes: 0 every role recorded (now or before); 1 a role differs or OpenFGA unavailable; 2 bad arguments.

In an OpenShift namespace, run it in a running core-api pod's core-api container:
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/authz-copy.js`;

type CutoverRole = (typeof CUTOVER_ROLE_NAMES)[number];

export interface AuthzCopyDeps {
  db: Database;
  client: AuthzClient;
  out: (line: string) => void;
  err: (line: string) => void;
}

export type CopyArgs = { mode: 'run' } | { mode: 'help' } | { mode: 'invalid'; problem: string };

export function parseCopyArgs(argv: readonly string[]): CopyArgs {
  try {
    const { values } = parseArgs({ args: [...argv], options: { help: { type: 'boolean', short: 'h' } }, strict: true });
    return values.help ? { mode: 'help' } : { mode: 'run' };
  } catch (error) {
    return { mode: 'invalid', problem: errorMessage(error) };
  }
}

/** Prints the usage, to stdout for `--help` (exit 0), to stderr after an argument error (exit 2). */
export function answerCopyArgs(
  args: Exclude<CopyArgs, { mode: 'run' }>,
  { out, err }: Pick<AuthzCopyDeps, 'out' | 'err'>,
) {
  if (args.mode === 'help') {
    out(USAGE);
    return 0;
  }
  err(`authz-copy: ${args.problem}\n\n${USAGE}`);
  return 2;
}

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
/** Postgres takes at most 65535 parameters per statement. */
const BATCH = 1000;

const batches = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) =>
    items.slice(index * BATCH, (index + 1) * BATCH),
  );

type Holders = { status: 'ok'; users: string[] } | { status: 'unavailable' };

async function readHolders(client: AuthzClient, role: CutoverRole): Promise<Holders> {
  const read = await client.read(holdersFilter(role));
  return read.status === 'ok' ? { status: 'ok', users: read.tuples.map(({ user }) => user) } : read;
}

/** The holders that are principals here; the rest (`user:` ids with no principal, other users) can't be copied. */
async function principalsAmong(tx: Transaction, users: string[]): Promise<{ ids: string[]; unusable: string[] }> {
  const candidates = users.flatMap((user) => principalIdOf(user) ?? []).filter((id) => UUID.test(id));
  const known = new Set<string>();
  for (const batch of batches(candidates)) {
    // oxlint-disable-next-line no-await-in-loop -- batched to stay under Postgres's parameter limit.
    const rows = await tx.select({ id: principals.id }).from(principals).where(inArray(principals.id, batch));
    for (const { id } of rows) known.add(id);
  }
  return { ids: [...known], unusable: users.filter((user) => !known.has(principalIdOf(user) ?? '')) };
}

/**
 * Inserts a row for each holder without one, as `active` and `synced`. Takes the role's lock when the role is locked as a
 * whole (console admin), reading OpenFGA under it, so a revoke confirmed meanwhile can't be copied back.
 */
function copyRows(db: Database, client: AuthzClient, role: CutoverRole) {
  return db.transaction(async (tx) => {
    if (ROLES[role].lockScope === 'role') await lockRoleChange(tx, lockKeyOf({ role, principalId: '' }));
    const holders = await readHolders(client, role);
    if (holders.status !== 'ok') return 'unavailable' as const;
    const { ids, unusable } = await principalsAmong(tx, holders.users);
    let copied = 0;
    for (const batch of batches(ids)) {
      // oxlint-disable-next-line no-await-in-loop -- batched to stay under Postgres's parameter limit.
      const inserted = await tx
        .insert(principalRoles)
        .values(batch.map((principalId) => ({ principalId, role, state: 'active' as const, sync: 'synced' as const })))
        .onConflictDoNothing()
        .returning({ principalId: principalRoles.principalId });
      copied += inserted.length;
    }
    return { copied, unusable };
  });
}

/** Copies, re-reads and compares one role; records its cutover only when both hold the same principals. */
async function copyRole(
  db: Database,
  client: AuthzClient,
  role: CutoverRole,
  { out }: AuthzCopyDeps,
): Promise<boolean> {
  const done = await db.select().from(authzCutover).where(eq(authzCutover.role, role));
  if (done.length > 0) {
    out(`${role}: cutover already recorded; nothing copied`);
    return true;
  }
  const copy = await copyRows(db, client, role);
  const after = await readHolders(client, role);
  if (copy === 'unavailable' || after.status !== 'ok') {
    out(`${role}: OpenFGA unavailable; cutover not recorded`);
    return false;
  }
  const rows = await db
    .select({ principalId: principalRoles.principalId })
    .from(principalRoles)
    .where(and(eq(principalRoles.role, role), eq(principalRoles.state, 'active')));
  const table = new Set(rows.map(({ principalId }) => principalId));
  const openfga = new Set(after.users.map((user) => principalIdOf(user) ?? user));
  const differences = [
    ...[...openfga].filter((id) => !table.has(id)).map((id) => `only-in-openfga\t${role}\t${id}`),
    ...[...table].filter((id) => !openfga.has(id)).map((id) => `only-in-table\t${role}\t${id}`),
    ...copy.unusable.map((user) => `not-a-principal\t${role}\t${user}`),
  ];
  for (const line of differences) out(line);
  if (differences.length > 0) {
    out(`${role}: copied ${copy.copied} row(s); ${differences.length} difference(s), cutover not recorded`);
    return false;
  }
  await db.insert(authzCutover).values({ role, holderCount: table.size }).onConflictDoNothing();
  out(`${role}: copied ${copy.copied} row(s); ${table.size} holder(s) match; cutover recorded`);
  return true;
}

/** Copies each cutover role in turn; 0 when every role is recorded, 1 otherwise. */
export async function runAuthzCopy(deps: AuthzCopyDeps): Promise<number> {
  let complete = true;
  for (const role of CUTOVER_ROLE_NAMES) {
    // oxlint-disable-next-line no-await-in-loop -- one role at a time, so their output stays together.
    if (!(await copyRole(deps.db, deps.client, role, deps))) complete = false;
  }
  if (!complete) deps.err('authz-copy: not every role matched; run it again once the differences are resolved');
  return complete ? 0 : 1;
}
