import { vi } from 'vitest';

import type { Person } from '../api/feature-flags';
import type { Member } from '../api/members';
import type { ActivityItem, WorkspaceEvent, WorkspaceEventKind } from '../api/platform-workspaces';
import type { RoleEvent } from '../api/role-history';
import type { Workspace } from '../api/workspaces';
import { SYNC_REASON } from '../components/role-history/role-labels';
import { ADMIN, fakeConsoleApi, nestError, type FakeConsoleApi, type RecordedCall } from './fake-console-api';
import { serviceRefusal } from './fake-services';
import { workspaceRead } from './fake-workspaces';

const WORKSPACES = '/api/v1/console/workspaces';
const DASHBOARD = '/api/v1/console/dashboard';
const PEOPLE_SEARCH = '/api/v1/console/people/search';
const ONE = /^\/api\/v1\/console\/workspaces\/([^/]+)(?:\/(archive|restore|activity|members))?$/;
const T0 = Date.parse('2026-12-10T17:00:00.000Z');

type Body = Record<string, unknown>;
type Refusal = { method: string; path: string; respond: () => Response };

/** A role change on a workspace, by ADMIN, as Activity and the dashboard list it. */
export function workspaceRoleEvent(id: number, subject: Person, fields: Partial<RoleEvent> = {}) {
  const event: RoleEvent = {
    id,
    role: 'workspace-admin',
    relation: 'admin',
    object: 'workspace:unknown',
    action: 'grant',
    status: 'applied',
    subject: { principalId: subject.principalId, name: subject.displayName },
    workspace: null,
    actor: { kind: 'principal', principalId: ADMIN.id, name: ADMIN.name },
    reason: null,
    createdAt: new Date(T0 + id * 60_000).toISOString(),
    ...fields,
  };
  return event;
}

interface Init {
  /** Console users the first-admin search finds; residents are never offered. */
  people?: Person[];
  workspaces?: Workspace[];
  members?: Record<string, Member[]>;
  roleEvents?: RoleEvent[];
  consoleApi?: FakeConsoleApi;
}

const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null;
const text = (body: Body, key: string) => (typeof body[key] === 'string' ? body[key].trim() : undefined);
const NAME_TAKEN = 'A workspace with this name already exists';
const nameTaken = () =>
  Response.json(
    { statusCode: 409, error: 'Conflict', message: NAME_TAKEN, reason: 'name-taken', fields: { name: NAME_TAKEN } },
    { status: 409 },
  );

/**
 * core-api's platform workspace routes in memory, in front of a FakeConsoleApi: the list, create (409 `name-taken`
 * ignoring case), edit, archive (409 while it has published services) and restore (`sync` as `nextSync` says), Activity
 * (newest first, cursor strings), the read-only members list, the dashboard and the console people search. Workspaces
 * live in the console fake's `workspaces`, so its workspace read and the shell see every change.
 */
export class FakePlatformWorkspaces {
  people: Person[];
  members: Record<string, Member[]>;
  roleEvents: RoleEvent[];
  activity: Record<string, ActivityItem[]> = {};
  /** What the next create answers for its first admin's access. */
  firstAdminAccess: 'applied' | 'pending' = 'applied';
  /** The `sync` an archive or restore answers: `pending` when its push to OpenFGA failed. */
  nextSync: 'pending' | 'synced' = 'synced';
  /** Answers a member add; each succeeds at once unless a test replaces it. */
  addMember: (body: Body) => Response = (body) => this.added(body);
  readonly consoleApi: FakeConsoleApi;
  readonly calls: RecordedCall[] = [];
  private readonly refusals: Refusal[] = [];
  private clock = T0;

  constructor({ people = [], workspaces = [], members = {}, roleEvents = [], consoleApi }: Init = {}) {
    this.people = people;
    this.members = members;
    this.roleEvents = roleEvents;
    this.consoleApi = consoleApi ?? fakeConsoleApi();
    this.consoleApi.workspaces = [...this.consoleApi.workspaces, ...workspaces];
    const delegate = this.consoleApi.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input, init) => this.handle(input, init, delegate)),
    );
  }

  get workspaces(): Workspace[] {
    return this.consoleApi.workspaces;
  }

  /** The next matching call (exact path) answers `respond()` instead; nothing changes. */
  refuseNext(method: string, path: string, respond: () => Response): void {
    this.refusals.push({ method, path, respond });
  }

  callsTo(method: string, path: string): RecordedCall[] {
    return this.calls.filter((call) => call.method === method && call.path.split('?')[0] === path);
  }

  /** Records a workspace event on `workspaceId`'s Activity, newest last: the admin's, or a repair the sync job's. */
  record(workspaceId: string, kind: WorkspaceEventKind, before: string | null = null, after: string | null = null) {
    this.clock += 60_000;
    const items = this.activity[workspaceId] ?? [];
    const event: WorkspaceEvent = {
      id: items.length + 1,
      kind,
      ...(kind === 'sync-repaired'
        ? { actor: { kind: 'system', principalId: null, name: null }, reason: SYNC_REASON }
        : { actor: { kind: 'principal', principalId: ADMIN.id, name: ADMIN.name }, reason: null }),
      before,
      after,
      createdAt: new Date(this.clock).toISOString(),
    };
    this.activity[workspaceId] = [...items, { source: 'workspace', cursor: `w-${event.id}`, event }];
  }

  /** Adds a role change to `workspaceId`'s Activity, newest last. */
  recordRole(workspaceId: string, event: RoleEvent) {
    const items = this.activity[workspaceId] ?? [];
    this.activity[workspaceId] = [...items, { source: 'role', cursor: `r-${event.id}`, event }];
  }

  private async handle(input: RequestInfo | URL, init: RequestInit | undefined, delegate: typeof fetch) {
    const url = new URL(input instanceof Request ? input.url : input, 'https://console.example.test');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const fields = isBody(body) ? body : {};
    const answer = this.consoleApi.signedIn ? this.route(method, url, fields) : undefined;
    if (!answer) return delegate(input, init);
    this.calls.push({ method, path: `${url.pathname}${url.search}`, body });
    const refusal = this.refusals.findIndex((r) => r.method === method && r.path === url.pathname);
    if (refusal >= 0) return this.refusals.splice(refusal, 1)[0]!.respond();
    return answer();
  }

  /** The answer for one of these routes, run only when no refusal stands in; undefined for anyone else's. */
  private route(method: string, url: URL, body: Body): (() => Response) | undefined {
    const { pathname, searchParams } = url;
    if (pathname === DASHBOARD && method === 'GET') return () => this.dashboard();
    if (pathname === PEOPLE_SEARCH && method === 'POST') return () => this.search(body);
    if (pathname === WORKSPACES && method === 'GET') return () => this.list(searchParams);
    if (pathname === WORKSPACES && method === 'POST') return () => this.create(body);
    const match = ONE.exec(pathname);
    return match ? this.workspaceRoute(method, decodeURIComponent(match[1]!), match[2], searchParams, body) : undefined;
  }

  /** As `route`, for one workspace's own path or an action under it. */
  private workspaceRoute(method: string, id: string, action: string | undefined, query: URLSearchParams, body: Body) {
    if (!action) return method === 'PATCH' ? () => this.edit(id, body) : undefined;
    if (action === 'activity') return () => this.activityPage(id, query);
    if (action === 'members') {
      return method === 'POST' ? () => this.addMember(body) : () => this.memberPage(id, query);
    }
    return method === 'POST' ? () => this.setStatus(id, action === 'archive') : undefined;
  }

  private find(id: string) {
    return this.workspaces.find((workspace) => workspace.id === id);
  }

  private replace(updated: Workspace) {
    this.consoleApi.workspaces = this.workspaces.map((w) => (w.id === updated.id ? updated : w));
    return Response.json(updated);
  }

  private isTaken(name: string, except?: string) {
    return this.workspaces.some((w) => w.id !== except && w.name.toLowerCase() === name.toLowerCase());
  }

  private dashboard() {
    const count = (status: string) => this.workspaces.filter((w) => w.status === status).length;
    return Response.json({
      workspaces: { active: count('active'), archived: count('archived') },
      consoleUsers: this.people.filter((p) => p.kind === 'console-user').length + 1,
      portalUsers: this.people.filter((p) => p.kind === 'resident').length,
      recentRoleChanges: this.roleEvents.toSorted((a, b) => b.id - a.id).slice(0, 10),
    });
  }

  private search(body: Body) {
    const query = (text(body, 'query') ?? '').toLowerCase();
    const results = this.people.filter(
      (p) => p.kind === 'console-user' && `${p.displayName}\n${p.email ?? ''}`.toLowerCase().includes(query),
    );
    return Response.json({ results, more: false });
  }

  private list(query: URLSearchParams) {
    const q = query.get('q')?.toLowerCase();
    const status = query.get('status');
    const sign = query.get('order') === 'desc' ? -1 : 1;
    const key = query.get('sort') === 'createdAt' ? 'createdAt' : 'name';
    const matching = this.workspaces
      .filter((w) => (!q || w.name.toLowerCase().includes(q)) && (!status || w.status === status))
      .toSorted((a, b) => sign * a[key].localeCompare(b[key]) || a.id.localeCompare(b.id));
    const limit = Number(query.get('limit') ?? 20);
    const offset = Number(query.get('offset') ?? 0);
    return Response.json({ items: matching.slice(offset, offset + limit), total: matching.length, limit, offset });
  }

  private create(body: Body) {
    const name = text(body, 'name') ?? '';
    if (this.isTaken(name)) return nameTaken();
    const admin = this.people.find((p) => p.principalId === body['firstAdminPrincipalId']);
    if (admin?.kind !== 'console-user') {
      return nestError(409, 'Not a console user', 'Conflict', 'not-console-principal');
    }
    const id = `00000000-0000-4000-9000-${String(this.workspaces.length + 1).padStart(12, '0')}`;
    const workspace = workspaceRead(
      { id, name },
      {
        description: text(body, 'description') || null,
        admins: [{ principalId: admin.principalId, displayName: admin.displayName }],
      },
    );
    this.consoleApi.workspaces = [...this.workspaces, workspace];
    this.record(id, 'created', null, name);
    return Response.json({ workspace, firstAdminAccess: this.firstAdminAccess }, { status: 201 });
  }

  private edit(id: string, body: Body) {
    const found = this.find(id);
    if (!found) return nestError(404, 'No such workspace', 'Not Found');
    const name = text(body, 'name') ?? found.name;
    if (this.isTaken(name, id)) return nameTaken();
    const description = body['description'] === undefined ? found.description : text(body, 'description') || null;
    if (name !== found.name) this.record(id, 'renamed', found.name, name);
    if (description !== found.description) this.record(id, 'description-changed', found.description, description);
    return this.replace({ ...found, name, description });
  }

  private setStatus(id: string, archive: boolean) {
    const found = this.find(id);
    if (!found) return nestError(404, 'No such workspace', 'Not Found');
    const live = this.consoleApi.services.filter((s) => s.workspaceId === id && s.status === 'published');
    if (archive && live.length > 0) {
      const services = live.map((s) => ({ id: s.id, name: s.published!.content.name.en }));
      return serviceRefusal(409, 'workspace-has-published-services', { services });
    }
    this.record(id, archive ? 'archived' : 'restored');
    return this.replace({ ...found, status: archive ? 'archived' : 'active', readOnly: archive, sync: this.nextSync });
  }

  private activityPage(id: string, query: URLSearchParams) {
    const newestFirst = (this.activity[id] ?? []).toReversed();
    const limit = Number(query.get('limit') ?? 20);
    const before = query.get('before');
    const start = before ? newestFirst.findIndex((item) => item.cursor === before) + 1 : 0;
    const items = newestFirst.slice(start, start + limit);
    const older = start + limit < newestFirst.length ? items.at(-1)!.cursor : null;
    return Response.json({ items, older, newer: start > 0 ? items[0]!.cursor : null });
  }

  private added(body: Body) {
    const who = this.people.find((p) => p.principalId === body['principalId']);
    if (!who) return nestError(409, 'Not a console user', 'Conflict', 'not-console-principal');
    const { principalId, displayName, email } = who;
    const member = { principalId, displayName, email, role: body['role'], pending: null };
    return Response.json({ changed: true, member }, { status: 201 });
  }

  private memberPage(id: string, query: URLSearchParams) {
    const all = this.members[id] ?? [];
    const limit = Number(query.get('limit') ?? 20);
    const offset = Number(query.get('offset') ?? 0);
    const readOnly = this.find(id)?.readOnly ?? false;
    return Response.json({ items: all.slice(offset, offset + limit), total: all.length, limit, offset, readOnly });
  }
}

export function fakePlatformWorkspaces(init: Init = {}): FakePlatformWorkspaces {
  return new FakePlatformWorkspaces(init);
}
