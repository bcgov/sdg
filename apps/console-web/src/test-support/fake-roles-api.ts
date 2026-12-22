import { vi } from 'vitest';

import { ADMINS_PATH, type Admin } from '../api/admins';
import type { Person } from '../api/feature-flags';
import { PEOPLE_PATH } from '../api/people';
import { ROLE_HISTORY_PATH, type RoleEvent } from '../api/role-history';
import { ADMIN, fakeConsoleApi, nestError, type FakeConsoleApi, type RecordedCall } from './fake-console-api';
import { cursorPage } from './fake-feature-flag-list';

const T0 = Date.parse('2026-12-01T17:00:00.000Z');
const PEOPLE_SEARCH = '/api/v1/console/people/search';
const SORT_FIELDS: Readonly<Record<string, (admin: Admin) => string>> = {
  name: (admin) => admin.displayName,
  email: (admin) => admin.email ?? '',
  grantedAt: (admin) => admin.grantedAt ?? '',
};

/** The signed-in administrator (FakeConsoleApi's ADMIN) as a console user and an admin. */
export const SIGNED_IN: Person = {
  principalId: ADMIN.id,
  displayName: ADMIN.name,
  email: ADMIN.email,
  kind: 'console-user',
  lastSignInAt: new Date(T0).toISOString(),
};

export const adminOf = (who: Person, grantedAt: string | null = new Date(T0).toISOString()): Admin => ({
  principalId: who.principalId,
  displayName: who.displayName,
  email: who.email,
  grantedAt,
});

/** A history row: `fields` overrides a console-admin grant to `subject` by ADMIN with reason "Joined the team". */
export function roleEvent(id: number, subject: Person, fields: Partial<RoleEvent> = {}): RoleEvent {
  return {
    id,
    role: 'console-admin',
    relation: 'admin',
    object: 'console:sdg',
    action: 'grant',
    status: 'applied',
    subject: { principalId: subject.principalId, name: subject.displayName },
    actor: { kind: 'principal', principalId: ADMIN.id, name: ADMIN.name },
    reason: 'Joined the team',
    createdAt: new Date(T0 + id * 60_000).toISOString(),
    ...fields,
  };
}

type Refusal = { method: string; path: string; respond: () => Response | Promise<Response> };
type Body = Record<string, unknown>;

interface Init {
  people?: Person[];
  admins?: Admin[];
  events?: RoleEvent[];
  rolesUnavailable?: boolean;
  consoleApi?: FakeConsoleApi;
}

const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null;

const isOurs = (pathname: string) =>
  [ADMINS_PATH, ROLE_HISTORY_PATH, PEOPLE_PATH].some((path) => pathname.startsWith(path));

function hrefOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/**
 * core-api's console admin, role history and people routes in memory, in front of a FakeConsoleApi (which owns the
 * session): grants only to console users (409 `not-console-principal`), refuses revoking ADMIN (403 `self-revoke`) or
 * the last admin (403 `last-admin`), answers `changed: false` when nothing changes, and records each change.
 */
export class FakeRolesApi {
  people: Person[];
  admins: Admin[];
  events: RoleEvent[];
  rolesUnavailable: boolean;
  readonly consoleApi: FakeConsoleApi;
  readonly calls: RecordedCall[] = [];
  private readonly refusals: Refusal[] = [];

  constructor({ people = [], admins = [], events = [], rolesUnavailable = false, consoleApi }: Init = {}) {
    this.people = [SIGNED_IN, ...people];
    this.admins = [...admins];
    this.events = [...events];
    this.rolesUnavailable = rolesUnavailable;
    this.consoleApi = consoleApi ?? fakeConsoleApi();
    const delegate = this.consoleApi.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input, init) => this.handle(input, init, delegate)),
    );
  }

  /** The next matching call (exact path, no query) answers `respond()` instead; nothing changes. */
  refuseNext(method: string, path: string, respond: Refusal['respond']): void {
    this.refusals.push({ method, path, respond });
  }

  callsTo(method: string, path: string): RecordedCall[] {
    return this.calls.filter((call) => call.method === method && call.path.split('?')[0] === path);
  }

  private async handle(input: RequestInfo | URL, init: RequestInit | undefined, delegate: typeof fetch) {
    const url = new URL(hrefOf(input), 'https://console.example.test');
    if (!isOurs(url.pathname)) return delegate(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    this.calls.push({ method, path: `${url.pathname}${url.search}`, body });
    if (!this.consoleApi.signedIn) return nestError(401, 'Unauthorized');
    const refusal = this.refusals.findIndex((r) => r.method === method && r.path === url.pathname);
    if (refusal >= 0) return this.refusals.splice(refusal, 1)[0]!.respond();
    return this.route(method, url, isBody(body) ? body : {});
  }

  private route(method: string, url: URL, body: Body): Response {
    const { pathname, searchParams } = url;
    if (pathname === ADMINS_PATH && method === 'GET') return Response.json(this.adminPage(searchParams));
    if (pathname === ROLE_HISTORY_PATH && method === 'GET') return Response.json(this.historyPage(searchParams));
    if (pathname === PEOPLE_SEARCH && method === 'POST') return this.search(body);
    const admin = /^\/api\/v1\/console\/admins\/([^/]+)$/.exec(pathname);
    if (admin && (method === 'PUT' || method === 'DELETE')) return this.change(method, admin[1]!, body);
    const person = /^\/api\/v1\/console\/people\/([^/]+)$/.exec(pathname);
    if (person && method === 'GET') return this.person(person[1]!);
    return nestError(404, `Cannot ${method} ${pathname}`, 'Not Found');
  }

  private adminPage(query: URLSearchParams) {
    const limit = Number(query.get('limit') ?? 20);
    const q = query.get('q')?.toLowerCase();
    const value = SORT_FIELDS[query.get('sort') ?? 'name'] ?? SORT_FIELDS['name']!;
    const sign = query.get('order') === 'desc' ? -1 : 1;
    const matching = this.admins
      .filter((a) => !q || `${a.displayName}\n${a.email ?? ''}`.toLowerCase().includes(q))
      .toSorted((a, b) => sign * value(a).localeCompare(value(b)) || (a.principalId < b.principalId ? -1 : 1));
    const requested = Number(query.get('offset') ?? 0);
    const offset =
      requested < matching.length ? requested : Math.max(0, Math.ceil(matching.length / limit) - 1) * limit;
    return { items: matching.slice(offset, offset + limit), total: matching.length, limit, offset };
  }

  private historyPage(query: URLSearchParams) {
    const principalId = query.get('principalId');
    const newestFirst = this.events
      .filter((event) => principalId === null || event.subject.principalId === principalId)
      .toSorted((a, b) => b.id - a.id);
    return cursorPage(newestFirst, query);
  }

  private search(body: Body): Response {
    const query = String(body['query']).trim().toLowerCase();
    const results = this.people
      .filter((p) => body['audience'] !== 'console' || p.kind === 'console-user')
      .filter((p) => `${p.displayName}\n${p.email ?? ''}`.toLowerCase().includes(query));
    return Response.json({ results, more: false });
  }

  private change(method: 'PUT' | 'DELETE', rawId: string, body: Body): Response {
    const reason = typeof body['reason'] === 'string' ? body['reason'].trim() : '';
    if (reason === '' || reason.length > 500) return nestError(400, ['reason: Required'], 'Bad Request');
    const who = this.people.find((p) => p.principalId === decodeURIComponent(rawId));
    if (!who) return nestError(404, 'No such person', 'Not Found');
    const isAdmin = this.admins.some((a) => a.principalId === who.principalId);
    if (method === 'PUT') {
      if (who.kind !== 'console-user') return nestError(409, 'Not a console user', 'Conflict', 'not-console-principal');
      if (isAdmin) return Response.json({ changed: false });
      this.admins = [...this.admins, adminOf(who)];
      return Response.json({ changed: true, event: this.record(who, 'grant', reason) });
    }
    if (who.principalId === ADMIN.id)
      return nestError(403, 'You cannot revoke your own admin', 'Forbidden', 'self-revoke');
    if (!isAdmin) return Response.json({ changed: false });
    if (this.admins.length === 1) return nestError(403, 'The last admin cannot be revoked', 'Forbidden', 'last-admin');
    this.admins = this.admins.filter((a) => a.principalId !== who.principalId);
    return Response.json({ changed: true, event: this.record(who, 'revoke', reason) });
  }

  private record(who: Person, action: 'grant' | 'revoke', reason: string): RoleEvent {
    const id = Math.max(0, ...this.events.map((event) => event.id)) + 1;
    const event = roleEvent(id, who, { action, reason });
    this.events.push(event);
    return event;
  }

  private person(rawId: string): Response {
    const who = this.people.find((p) => p.principalId === decodeURIComponent(rawId));
    if (!who) return nestError(404, 'No such person', 'Not Found');
    const held = this.admins.some((a) => a.principalId === who.principalId) ? ['console-admin'] : [];
    const at = new Date(T0).toISOString();
    return Response.json({
      principalId: who.principalId,
      displayName: who.displayName,
      email: who.email,
      createdAt: at,
      portalSignedInAt: who.kind === 'resident' ? who.lastSignInAt : null,
      consoleSignedInAt: who.kind === 'console-user' ? who.lastSignInAt : null,
      roles: this.rolesUnavailable ? { status: 'unavailable' } : { status: 'ok', held },
    });
  }
}

export function fakeRolesApi(init: Init = {}): FakeRolesApi {
  return new FakeRolesApi(init);
}
