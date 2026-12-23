import { vi } from 'vitest';

import type { CodeLists } from '../api/code-lists';
import type { Member } from '../api/members';
import type { Organization } from '../api/organizations';
import type { ServiceClient, ServiceClientAction, ServiceClientEvent } from '../api/service-clients';
import type { ConsoleService, ServiceEvent, ServiceVersion } from '../api/services';
import type { MyWorkspaces, Workspace } from '../api/workspaces';
import { type FakePerson, membersRoute, type MemberState, workspaceEditRoute } from './fake-members';
import { CODE_LISTS_FIXTURE, type OrganizationState, organizationsRoute } from './fake-organizations';
import { publishedServicesRoute } from './fake-service-drafts';
import { servicesRoute, type ServiceState } from './fake-services';
import { workspaceRoute, type WorkspaceState } from './fake-workspaces';

export const ADMIN = { id: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', name: 'Ada Lovelace', email: 'ada@gov.bc.ca' };

const BASE = '/api/v1/console/service-clients';
const FLAGS = '/api/v1/shared/flags';
const HELLO_WORLD = '/api/v1/shared/hello-world';
const DASHBOARD = '/api/v1/console/dashboard';
const T0 = Date.parse('2026-11-01T17:00:00.000Z');

export function serviceClient(clientId: string, overrides: Partial<ServiceClient> = {}): ServiceClient {
  const at = new Date(T0).toISOString();
  return { clientId, displayName: `${clientId} display`, enabled: true, createdAt: at, updatedAt: at, ...overrides };
}

export interface RecordedCall {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

type Refusal = { method: string; path: string | RegExp; respond: () => Response | Promise<Response> };

export const nestError = (statusCode: number, message: string | string[], error?: string, reason?: string) =>
  Response.json(
    { statusCode, message, ...(error ? { error } : {}), ...(reason ? { reason } : {}) },
    { status: statusCode },
  );

/** core-api's 403 to a caller who doesn't hold console admin. */
export const consoleAdminRequired = () =>
  nestError(403, 'Console admin is required', 'Forbidden', 'console-admin-required');

/** The URL a `fetch` call was made with. */
function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

type InitFields =
  | 'signedIn'
  | 'clients'
  | 'events'
  | 'flags'
  | 'myWorkspaces'
  | 'workspaces'
  | 'members'
  | 'people'
  | 'organizations'
  | 'services'
  | 'serviceEvents'
  | 'earlierVersions';

/**
 * An in-memory console-api behind a stubbed `fetch`: the session, the registry and its history behave like
 * core-api's (409 on a duplicate, 404 on a missing client, history newest first with cursors). `flags` are the
 * evaluated flags `shared/flags` lists, and `shared/hello-world` answers 404 unless `hello_world` is among them.
 * `refuseNext` makes the next matching call answer something else, e.g. a 503, without touching the registry.
 * `myWorkspaces` is what `console/me/workspaces` answers (by default a platform admin with no workspace, who lands on
 * Platform › Dashboard), and `workspaces` what each workspace read answers (fake-workspaces.ts). `members` are each
 * workspace's members, `people` whom the add dialog finds, and `syncFails` keeps changes pending (fake-members.ts).
 * `organizations` and `codeLists` answer the organization routes and the B.C. lists (fake-organizations.ts), and
 * `services`, `serviceEvents` and `earlierVersions` the workspace service routes (fake-services.ts).
 */
export class FakeConsoleApi implements WorkspaceState, MemberState, OrganizationState, ServiceState {
  signedIn: boolean;
  clients: ServiceClient[];
  events: ServiceClientEvent[];
  flags: Record<string, true>;
  myWorkspaces: MyWorkspaces;
  workspaces: Workspace[];
  members: Record<string, Member[]>;
  people: FakePerson[];
  organizations: Organization[];
  services: ConsoleService[];
  serviceEvents: Record<string, ServiceEvent[]>;
  earlierVersions: Record<string, ServiceVersion[]>;
  codeLists: CodeLists = CODE_LISTS_FIXTURE;
  syncFails = false;
  readonly callerId = ADMIN.id;
  readonly calls: RecordedCall[] = [];
  readonly fetch = vi.fn<typeof fetch>((input, init) => this.handle(input, init));
  private readonly refusals: Refusal[] = [];
  private clock = T0;

  constructor({
    signedIn = true,
    clients = [],
    events = [],
    flags = {},
    myWorkspaces = { isPlatformAdmin: true, workspaces: [] },
    workspaces = [],
    members = {},
    people = [],
    organizations = [],
    services = [],
    serviceEvents = {},
    earlierVersions = {},
  }: Partial<Pick<FakeConsoleApi, InitFields>> = {}) {
    this.signedIn = signedIn;
    this.clients = [...clients];
    this.events = [...events];
    this.flags = { ...flags };
    this.myWorkspaces = myWorkspaces;
    this.workspaces = [...workspaces];
    this.members = { ...members };
    this.people = [...people];
    this.organizations = [...organizations];
    this.services = [...services];
    this.serviceEvents = { ...serviceEvents };
    this.earlierVersions = { ...earlierVersions };
    vi.stubGlobal('fetch', this.fetch);
  }

  refuseNext(method: string, path: string | RegExp, respond: Refusal['respond']): void {
    this.refusals.push({ method, path, respond });
  }

  callsTo(method: string, path: string): RecordedCall[] {
    return this.calls.filter((call) => call.method === method && call.path.split('?')[0] === path);
  }

  record(clientId: string, action: ServiceClientAction): void {
    this.clock += 60_000;
    const id = (this.events.at(-1)?.id ?? 0) + 1;
    const createdAt = new Date(this.clock).toISOString();
    this.events.push({ id, clientId, action, actor: { principalId: ADMIN.id, name: ADMIN.name }, createdAt });
  }

  private async handle(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? 'GET').toUpperCase();
    const url = new URL(requestUrl(input), 'https://console.example.test');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    this.calls.push({ method, path: `${url.pathname}${url.search}`, body });
    const refusal = this.refusals.findIndex(
      (r) => r.method === method && (typeof r.path === 'string' ? r.path === url.pathname : r.path.test(url.pathname)),
    );
    if (refusal >= 0) return this.refusals.splice(refusal, 1)[0]!.respond();
    return this.route(method, url, body);
  }

  private route(method: string, url: URL, body: unknown): Response {
    const auth = this.authRoute(method, url.pathname);
    if (auth) return auth;
    if (!this.signedIn) return nestError(401, 'Unauthorized');
    const shared = this.sharedRoute(method, url.pathname);
    if (shared) return shared;
    const organization = organizationsRoute(this, method, url, body);
    if (organization) return organization;
    const service = publishedServicesRoute(this, url) ?? servicesRoute(this, method, url, body);
    if (service) return service;
    const workspace =
      membersRoute(this, method, url, body) ??
      workspaceEditRoute(this, method, url.pathname, body) ??
      workspaceRoute(this, method, url.pathname);
    if (workspace) return workspace;
    if (url.pathname === BASE && method === 'GET') return Response.json(this.clients);
    if (url.pathname === `${BASE}/history` && method === 'GET') return this.history(url.searchParams);
    if (url.pathname === BASE && method === 'POST') return this.add(body);
    return this.clientRoute(method, url.pathname);
  }

  /** console-api's own /api/auth routes, answered whether or not the administrator is signed in. */
  private authRoute(method: string, pathname: string): Response | undefined {
    if (pathname === '/api/auth/me') {
      return this.signedIn ? Response.json(ADMIN) : nestError(401, 'Unauthorized');
    }
    if (pathname === '/api/auth/keep-alive' && method === 'POST') {
      return this.signedIn ? Response.json({ idleExpiresAt: null }) : nestError(401, 'Unauthorized');
    }
    if (pathname === '/api/auth/logout' && method === 'POST') {
      this.signedIn = false;
      return Response.json({ redirectUrl: '/' });
    }
    return undefined;
  }

  /**
   * A quiet Platform › Dashboard, where a platform admin lands: its workspaces counted, ADMIN the only console user and
   * no role changes. fake-platform-workspaces.ts answers it in full.
   */
  private dashboard(): Response {
    const count = (status: Workspace['status']) => this.workspaces.filter((w) => w.status === status).length;
    return Response.json({
      workspaces: { active: count('active'), archived: count('archived') },
      consoleUsers: 1,
      portalUsers: 0,
      recentRoleChanges: [],
    });
  }

  /** core-api's `shared` routes and the dashboard, which console-api forwards for a signed-in administrator. */
  private sharedRoute(method: string, pathname: string): Response | undefined {
    if (method !== 'GET') return undefined;
    if (pathname === FLAGS) return Response.json(this.flags);
    if (pathname === DASHBOARD) return this.dashboard();
    if (pathname !== HELLO_WORLD) return undefined;
    return this.flags['hello_world'] ? Response.json({ message: 'Hello, world!' }) : nestError(404, 'Not Found');
  }

  /** `/service-clients/:clientId` (DELETE) and `/service-clients/:clientId/disable|enable` (POST). */
  private clientRoute(method: string, pathname: string): Response {
    const notFound = () => nestError(404, `Cannot ${method} ${pathname}`, 'Not Found');
    const match = /^\/api\/v1\/console\/service-clients\/([^/]+)(?:\/(disable|enable))?$/.exec(pathname);
    if (!match) return notFound();
    const clientId = decodeURIComponent(match[1]!);
    if (!this.clients.some((client) => client.clientId === clientId)) {
      return nestError(404, `No service client ${clientId} is registered`, 'Not Found');
    }
    const toggle = match[2];
    if (method === 'DELETE' && !toggle) return this.remove(clientId);
    if (method === 'POST' && toggle) return this.setEnabled(clientId, toggle === 'enable');
    return notFound();
  }

  private history(query: URLSearchParams): Response {
    const limit = Number(query.get('limit') ?? 20);
    const [clientId, before, after] = [query.get('clientId'), query.get('before'), query.get('after')];
    const all = this.events
      .filter((event) => clientId === null || event.clientId === clientId)
      .toSorted((a, b) => b.id - a.id);
    const items = after
      ? all.filter((event) => event.id > Number(after)).slice(-limit)
      : all.filter((event) => event.id < Number(before ?? Infinity)).slice(0, limit);
    const [first, last] = [items[0], items.at(-1)];
    return Response.json({
      items,
      older: last && last.id !== all.at(-1)?.id ? last.id : null,
      newer: first && first.id !== all[0]?.id ? first.id : null,
    });
  }

  private add(body: unknown): Response {
    const field = (name: string) => (typeof body === 'object' && body !== null ? String(Reflect.get(body, name)) : '');
    const [clientId, displayName] = [field('clientId'), field('displayName')];
    if (this.clients.some((client) => client.clientId === clientId)) {
      return nestError(409, `Service client ${clientId} is already registered`, 'Conflict');
    }
    const client = serviceClient(clientId, { displayName });
    this.clients = [...this.clients, client].toSorted((a, b) => (a.clientId < b.clientId ? -1 : 1));
    this.record(clientId, 'added');
    return Response.json(client, { status: 201 });
  }

  private setEnabled(clientId: string, enabled: boolean): Response {
    const current = this.clients.find((client) => client.clientId === clientId)!;
    const updated = { ...current, enabled };
    if (current.enabled !== enabled) {
      this.clients = this.clients.map((client) => (client.clientId === clientId ? updated : client));
      this.record(clientId, enabled ? 'enabled' : 'disabled');
    }
    return Response.json(updated);
  }

  private remove(clientId: string): Response {
    this.clients = this.clients.filter((client) => client.clientId !== clientId);
    this.record(clientId, 'removed');
    return new Response(null, { status: 204 });
  }
}

export function fakeConsoleApi(init: ConstructorParameters<typeof FakeConsoleApi>[0] = {}): FakeConsoleApi {
  return new FakeConsoleApi(init);
}
