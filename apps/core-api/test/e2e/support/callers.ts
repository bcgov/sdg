import { identities, principals } from '@repo/database';
import { sql } from 'drizzle-orm';
import type supertest from 'supertest';

import type { TestApp } from '../../../src/testing/app.js';
import type { CallerKey } from '../route-matrix.js';

/** Registry entries the gateway columns need: one registered and enabled, one registered and disabled. */
export const ENABLED_CLIENT = 'matrix-partner-enabled';
export const DISABLED_CLIENT = 'matrix-partner-disabled';
export const UNREGISTERED_CLIENT = 'matrix-partner-unregistered';

/** A Bearer token per caller kind; `anon` sends no Authorization header. */
export type CallerTokens = Readonly<Record<CallerKey, string | undefined>>;

/** Only Nest's error shape, plus a refusal's machine-readable `reason` (KTD10): a refusal carries no data. */
const ERROR_KEYS = new Set(['statusCode', 'message', 'error', 'reason']);

export function send(
  t: TestApp,
  method: string,
  path: string,
  token: string | undefined,
  body?: unknown,
): supertest.Test {
  const agent = t.http();
  const request = methodCall(agent, method, path);
  if (token !== undefined) request.set('Authorization', `Bearer ${token}`);
  return method === 'GET' || method === 'HEAD' || method === 'DELETE' ? request : request.send(body ?? {});
}

function methodCall(agent: supertest.Agent, method: string, path: string): supertest.Test {
  switch (method) {
    case 'GET':
      return agent.get(path);
    case 'HEAD':
      return agent.head(path);
    case 'POST':
      return agent.post(path);
    case 'PUT':
      return agent.put(path);
    case 'PATCH':
      return agent.patch(path);
    case 'DELETE':
      return agent.delete(path);
    default:
      throw new Error(`Unsupported method ${method}`);
  }
}

/** Fails test setup, not an assertion, when a call it relies on doesn't answer as expected. */
export function requireStatus(res: supertest.Response, status: number, what: string): void {
  if (res.status !== status)
    throw new Error(`${what}: expected ${status}, got ${res.status} ${JSON.stringify(res.body)}`);
}

/**
 * A resident who signed in before portal user existed (AE2): a principal with a portal sign-in marker, but no role in
 * OpenFGA and no grant in the history.
 */
async function seedResidentWithoutRole(t: TestApp, subject: string): Promise<void> {
  const [principal] = await t.database.db
    .insert(principals)
    .values({ displayName: 'Matrix Resident Without Role' })
    .returning({ id: principals.id });
  if (!principal) throw new Error('Seeding the resident without a role returned no row');
  await t.database.db
    .insert(identities)
    .values({ principalId: principal.id, issuer: t.idp.issuer, subject, portalSignedInAt: new Date() });
}

/**
 * Signs the console admin and the resident in (each granted their role), registers the gateway clients and returns a
 * token for every caller kind.
 */
export async function prepareCallers(t: TestApp): Promise<CallerTokens> {
  const { token: admin } = await t.signInConsoleAdmin();
  const { token: portal } = await t.signInResident({ sub: 'matrix-resident' });
  await seedResidentWithoutRole(t, 'matrix-resident-no-role');
  const registered = await Promise.all(
    [ENABLED_CLIENT, DISABLED_CLIENT].map((clientId) =>
      send(t, 'POST', '/api/v1/console/service-clients', admin, { clientId, displayName: clientId }),
    ),
  );
  for (const res of registered) requireStatus(res, 201, 'registering a service client');
  const disabled = await send(t, 'POST', `/api/v1/console/service-clients/${DISABLED_CLIENT}/disable`, admin);
  requireStatus(disabled, 200, 'disabling a service client');
  const [portalNoRole, staff, sa, saOff] = await Promise.all([
    t.idp.portalToken({ sub: 'matrix-resident-no-role' }),
    t.idp.consoleToken([], { sub: 'matrix-staff' }),
    t.idp.serviceAccountToken(ENABLED_CLIENT),
    t.idp.serviceAccountToken(DISABLED_CLIENT),
  ]);
  return { anon: undefined, portal, portalNoRole, console: staff, admin, sa, saOff };
}

/** Whether a refusal's body is empty or Nest's error shape and nothing else. */
export function hasNoData(body: unknown): boolean {
  if (body === undefined || body === null || body === '') return true;
  return typeof body === 'object' && Object.keys(body).every((key) => ERROR_KEYS.has(key));
}

/**
 * What a status says about authorization: the refusal (401 or 403), `ok` when the guard admitted the caller and the
 * handler answered (anything else below 500), or the status itself (a server error is never an answer).
 */
export function outcome(status: number): 'ok' | number {
  if (status === 401 || status === 403 || status >= 500) return status;
  return 'ok';
}

/** Every row of every table in the `core` schema, ordered, for before-and-after comparison. */
export async function snapshotCore(t: TestApp): Promise<Record<string, unknown[]>> {
  const tables = await t.database.db.execute<{ table_name: string }>(
    sql`select table_name from information_schema.tables where table_schema = 'core' and table_type = 'BASE TABLE' order by table_name`,
  );
  const contents = await Promise.all(
    tables.rows.map(async ({ table_name: table }) => {
      const rows = await t.database.db.execute(sql.raw(`select * from core."${table}" order by 1`));
      return [table, rows.rows] as const;
    }),
  );
  return Object.fromEntries(contents);
}

/** Requests in flight at once: supertest starts a listener per request, and hundreds together reset connections. */
const BATCH_SIZE = 16;

/** `fn` over `items`, `BATCH_SIZE` at a time, results in order. */
export function inBatches<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) batches.push(items.slice(i, i + BATCH_SIZE));
  return batches.reduce<Promise<R[]>>(
    async (done, batch) => [...(await done), ...(await Promise.all(batch.map(fn)))],
    Promise.resolve([]),
  );
}
