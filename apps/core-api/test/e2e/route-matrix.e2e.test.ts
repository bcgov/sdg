import { readFile } from 'node:fs/promises';

import { classifyPath, type Audience } from '@repo/server-core/forwarding';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '../../src/testing/app.js';
import {
  CALLER_KINDS,
  concretePath,
  expectationFor,
  type FrontDoor,
  type MatrixEntry,
  ROUTE_MATRIX,
  splitRoute,
} from './route-matrix.js';
import {
  hasNoData,
  inBatches,
  type MatrixCallers,
  outcome,
  prepareCallers,
  refusalRecords,
  send,
  snapshotCore,
  tokenFor,
} from './support/callers.js';

/** Swagger UI, served only outside production (`configureApp`), is not part of the matrix. */
const NON_PRODUCTION_PREFIX = '/api/docs';

const FRONT_DOORS: readonly FrontDoor[] = ['portal-bff', 'console-bff', 'gateway'];

/** The audiences each front door forwards: portal-api and console-api's `bff-options.ts` (plus `shared`), gateway-api. */
const FRONT_DOOR_AUDIENCES: Readonly<Record<FrontDoor, readonly Audience[]>> = {
  'portal-bff': ['portal', 'shared'],
  'console-bff': ['console', 'shared'],
  gateway: ['gateway'],
};

const DOCS = new URL('../../../../docs/access-control.md', import.meta.url);

interface RouteLayer {
  route?: { path?: unknown; methods?: unknown };
}

/** Express apps and routers are functions with properties. */
const isFunction = (value: unknown): value is Function => typeof value === 'function';

/** An Express 5 application exposing its router's stack. */
function hasStack(value: unknown): value is { router: { stack: RouteLayer[] } } {
  if (!isFunction(value) || !('router' in value)) return false;
  const { router } = value;
  return isFunction(router) && 'stack' in router && Array.isArray(router.stack);
}

/**
 * `METHOD /path` of every controller route Express holds. A controller route registers one method; Nest's
 * prefix-exclusion entries register every method and are not routes of their own.
 */
function registeredRoutes(t: TestApp): Set<string> {
  const instance: unknown = t.app.getHttpAdapter().getInstance();
  if (!hasStack(instance)) throw new Error('Express router stack not found');
  const routes = new Set<string>();
  for (const { route } of instance.router.stack) {
    if (typeof route?.path !== 'string' || typeof route.methods !== 'object' || route.methods === null) continue;
    const methods = Object.entries(route.methods).filter(([, on]) => on === true);
    if (methods.length !== 1 || route.path.startsWith(NON_PRODUCTION_PREFIX)) continue;
    routes.add(`${methods[0]![0].toUpperCase()} ${route.path}`);
  }
  return routes;
}

function frontDoorsOf(path: string): FrontDoor[] {
  const audience = classifyPath(path);
  if (audience === undefined) return [];
  return FRONT_DOORS.filter((door) => FRONT_DOOR_AUDIENCES[door].includes(audience));
}

const FRONT_DOOR_LABELS: Readonly<Record<FrontDoor, string>> = {
  'portal-bff': 'Portal BFF',
  'console-bff': 'Console BFF',
  gateway: 'Gateway',
};

/** The docs' row for an entry: route, guard, front doors, then one cell per caller kind. */
function docsRow(entry: MatrixEntry): string[] {
  const doors = entry.frontDoors.map((door) => FRONT_DOOR_LABELS[door]).join(', ') || 'None';
  const cells = CALLER_KINDS.map((caller) => {
    const expected = expectationFor(entry, caller);
    return expected === 'ok' ? '✅' : String(expected);
  });
  return [`\`${entry.route}\``, entry.guard, doors, ...cells];
}

/** The rows of the "### core-api" table in docs/access-control.md, as trimmed cells. */
async function docsTable(): Promise<string[][]> {
  const text = await readFile(DOCS, 'utf8');
  const start = text.indexOf('\n### core-api');
  if (start === -1) throw new Error('docs/access-control.md has no "### core-api" section');
  const end = text.indexOf('\n### ', start + 1);
  return text
    .slice(start, end === -1 ? undefined : end)
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    );
}

describe('Route authorization matrix (SDG-761, ISRA PR.AC-4)', () => {
  let t: TestApp;
  let callers: MatrixCallers;

  beforeAll(async () => {
    t = await createTestApp();
    callers = await prepareCallers(t);
  });

  afterAll(() => t.close());

  it('Should cover exactly the routes the app registers', () => {
    const matrix = ROUTE_MATRIX.map((entry) => entry.route);
    expect(new Set(matrix).size, 'duplicate matrix entries').toBe(matrix.length);
    expect([...registeredRoutes(t)].toSorted()).toEqual(matrix.toSorted());
  });

  it.each(ROUTE_MATRIX.map((entry) => [entry.route, entry] as const))(
    'Should answer %s as the matrix says for every caller, refusals without data',
    async (_route, entry) => {
      const { method, path } = splitRoute(entry.route);
      const responses = await Promise.all(
        CALLER_KINDS.map((caller) => send(t, method, concretePath(path), tokenFor(callers, entry, caller))),
      );
      // An admitted caller's body is the handler's; only a refusal must carry no data.
      const actual = CALLER_KINDS.map((caller, i) => {
        const answer = outcome(responses[i]!.status);
        return [caller, answer, answer === 'ok' || hasNoData(responses[i]!.body)];
      });
      expect(actual).toEqual(CALLER_KINDS.map((caller) => [caller, expectationFor(entry, caller), true]));
    },
  );

  // Except a refused console sign-in, which records the person by design (R6); its own tests cover what it writes.
  it('Should leave the database unchanged after every denied write', async () => {
    const before = await snapshotCore(t);
    const body = { clientId: 'matrix-denied', displayName: 'Denied', key: 'matrix-denied', enabled: true };
    const denied = ROUTE_MATRIX.flatMap((entry) => {
      const { method, path } = splitRoute(entry.route);
      if (method === 'GET') return [];
      return CALLER_KINDS.flatMap((caller) => {
        const expected = expectationFor(entry, caller);
        if (expected === 'ok' || refusalRecords(entry, caller)) return [];
        return [{ label: `${caller} ${entry.route}`, method, path, token: tokenFor(callers, entry, caller), expected }];
      });
    });
    const responses = await inBatches(denied, ({ method, path, token }) =>
      send(t, method, concretePath(path), token, body),
    );
    expect(responses.map((res, i) => [denied[i]!.label, outcome(res.status)])).toEqual(
      denied.map(({ label, expected }) => [label, expected]),
    );
    expect(await snapshotCore(t)).toEqual(before);
  });

  it.each(ROUTE_MATRIX.map((entry) => [entry.route, entry] as const))(
    'Should reach %s only through its front doors',
    (_route, entry) => {
      expect(frontDoorsOf(concretePath(splitRoute(entry.route).path))).toEqual(entry.frontDoors);
    },
  );

  it('Should match the core-api table in docs/access-control.md', async () => {
    expect(await docsTable()).toEqual(ROUTE_MATRIX.map((entry) => docsRow(entry)));
  });
});
