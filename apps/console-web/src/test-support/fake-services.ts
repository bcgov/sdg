import type { LocalizedText } from '../api/localized';
import type { ServiceContentInput } from '../api/service-content';
import type { ConsoleService, ServiceEvent, ServiceEventKind, ServiceVersion, VersionRef } from '../api/services';
import type { Workspace } from '../api/workspaces';
import type { OrganizationState } from './fake-organizations';
import { saveDraft } from './fake-service-drafts';
import { emptyContent, rowOf, service, version } from './service-fixtures';

const PATH = /^\/api\/v1\/console\/workspaces\/([^/]+)\/services(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/;
const T0 = Date.parse('2026-12-10T17:00:00.000Z');
/** The signed-in caller, who takes every step (fake-console-api.ts's ADMIN). */
const CALLER = { id: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', name: 'Ada Lovelace' };

export interface ServiceState extends OrganizationState {
  services: ConsoleService[];
  /** Each service's steps, oldest first, and its superseded versions, by service id. */
  serviceEvents: Record<string, ServiceEvent[]>;
  earlierVersions: Record<string, ServiceVersion[]>;
  readonly workspaces: Workspace[];
}

/** What the page's own requests send; core-api checks them itself. */
interface Body {
  readonly content?: ServiceContentInput;
  readonly name?: LocalizedText;
  readonly versionId?: string;
  readonly revision?: number;
  readonly comment?: string;
  readonly workspaceId?: string;
}

export const serviceRefusal = (statusCode: number, reason: string, extra: object = {}) =>
  Response.json({ statusCode, message: `Refused: ${reason}`, reason, ...extra }, { status: statusCode });

const notFound = () => Response.json({ statusCode: 404, message: 'No such service' }, { status: 404 });

/** Records a step on a service's history, newest last. */
export function recordStep(
  state: ServiceState,
  serviceId: string,
  kind: ServiceEventKind,
  fields: Partial<ServiceEvent> = {},
): void {
  const events = state.serviceEvents[serviceId] ?? [];
  const id = events.length + 1;
  const at = new Date(T0 + id * 60_000).toISOString();
  const none = { author: null, reason: null, before: null, after: null, versionId: null };
  const actor = { kind: 'principal', ...CALLER };
  state.serviceEvents = {
    ...state.serviceEvents,
    [serviceId]: [...events, { id, kind, at, actor, ...none, ...fields }],
  };
}

function save(state: ServiceState, changed: ConsoleService, status = 200): Response {
  state.services = [...state.services.filter(({ id }) => id !== changed.id), changed];
  return Response.json(changed, { status });
}

function list({ services }: ServiceState, workspaceId: string, query: URLSearchParams): Response {
  const [q, wanted] = [query.get('q')?.toLowerCase() ?? '', query.get('state')];
  const sign = query.get('order') === 'desc' ? -1 : 1;
  const matching = services
    .filter((found) => found.workspaceId === workspaceId)
    .map(rowOf)
    .filter(({ name }) => name.en.toLowerCase().includes(q))
    .filter(({ state, openState }) => wanted === null || wanted === state || wanted === openState)
    .toSorted((a, b) =>
      query.get('sort') === 'updatedAt'
        ? sign * a.updatedAt.localeCompare(b.updatedAt)
        : sign * a.name.en.localeCompare(b.name.en),
    );
  const [limit, offset] = [Number(query.get('limit') ?? 20), Number(query.get('offset') ?? 0)];
  return Response.json({ items: matching.slice(offset, offset + limit), total: matching.length, limit, offset });
}

function create(state: ServiceState, workspaceId: string, { name }: Body): Response {
  const id = `00000000-0000-4000-c000-${String(state.services.length + 1).padStart(12, '0')}`;
  const open = version(`${id}-v1`, emptyContent(name!.en), { createdBy: CALLER, editedBy: CALLER });
  recordStep(state, id, 'created');
  return save(state, service(id, workspaceId, { open }), 201);
}

function history(state: ServiceState, serviceId: string, query: URLSearchParams): Response {
  const newestFirst = (state.serviceEvents[serviceId] ?? []).toReversed();
  const [limit, before] = [Number(query.get('limit') ?? 20), Number(query.get('before') ?? Infinity)];
  const items = newestFirst.filter(({ id }) => id < before).slice(0, limit);
  const last = items.at(-1);
  const newer = query.has('before') ? (items[0]?.id ?? null) : null;
  return Response.json({ items, older: last && last.id > 1 ? last.id : null, newer });
}

function publish(state: ServiceState, found: ConsoleService, open: ServiceVersion): Response {
  if (found.published) {
    const earlier: ServiceVersion = { ...found.published, state: 'superseded' };
    state.earlierVersions[found.id] = [...(state.earlierVersions[found.id] ?? []), earlier];
  }
  recordStep(state, found.id, 'published', { author: open.editedBy, versionId: open.id });
  const published: ServiceVersion = { ...open, state: 'published', publishedAt: new Date(T0).toISOString() };
  return save(state, service(found.id, found.workspaceId, { published }));
}

/** The steps on the open version, each refused when it isn't the one the caller read. */
function openStep(state: ServiceState, found: ConsoleService, step: string, body: Body): Response | undefined {
  const { id, workspaceId, open, published, status } = found;
  if (open?.id !== body.versionId || open?.revision !== body.revision || !open) {
    return serviceRefusal(409, 'draft-changed');
  }
  const withOpen = (next: ServiceVersion | null) =>
    save(state, service(id, workspaceId, { open: next, published, status }));
  if ((step === 'submit' || step === 'publish') && open.missing.length > 0) {
    return serviceRefusal(400, 'service-incomplete', { missing: open.missing });
  }
  switch (step) {
    case 'submit':
      recordStep(state, id, 'submitted');
      return withOpen({ ...open, state: 'in_review', returnComment: null });
    case 'withdraw':
      recordStep(state, id, 'withdrawn');
      return withOpen({ ...open, state: 'draft' });
    case 'return':
      recordStep(state, id, 'returned', { reason: body.comment ?? null });
      return withOpen({ ...open, state: 'draft', returnComment: body.comment ?? null });
    case 'discard':
      recordStep(state, id, 'draft-discarded', { versionId: open.id });
      return withOpen(null);
    default:
      return step === 'publish' ? publish(state, found, open) : undefined;
  }
}

function move(state: ServiceState, found: ConsoleService, { workspaceId }: Body): Response {
  const name = (id: string | undefined) => state.workspaces.find((workspace) => workspace.id === id)?.name ?? null;
  recordStep(state, found.id, 'moved', { before: name(found.workspaceId), after: name(workspaceId) });
  return save(state, { ...found, workspaceId: workspaceId! });
}

function takeStep(state: ServiceState, found: ConsoleService, name: string, body: Body): Response | undefined {
  const { id, workspaceId, open, published } = found;
  if (name === 'move') return move(state, found, body);
  if (name === 'unpublish' || name === 'republish') {
    const status = name === 'republish' ? 'published' : 'unpublished';
    recordStep(state, id, name === 'republish' ? 'republished' : 'unpublished', { versionId: published?.id ?? null });
    return save(state, service(id, workspaceId, { open, published, status }));
  }
  if (name !== 'draft') return openStep(state, found, name, body);
  if (open || !published) return serviceRefusal(409, 'draft-exists');
  recordStep(state, id, 'draft-started');
  const draft = version(`${published.id}-draft`, published.content, { createdBy: CALLER, editedBy: CALLER });
  return save(state, service(id, workspaceId, { open: draft, published, status: found.status }), 201);
}

function remove(state: ServiceState, found: ConsoleService, { versionId, revision }: VersionRef): Response {
  if (!found.deletable) return serviceRefusal(409, 'service-was-published');
  const { open } = found;
  if (open?.id !== versionId || open.revision !== revision) return serviceRefusal(409, 'draft-changed');
  state.services = state.services.filter(({ id }) => id !== found.id);
  return new Response(null, { status: 204 });
}

function oneVersion(state: ServiceState, { id, open, published }: ConsoleService, versionId?: string): Response {
  const versions = [open, published, ...(state.earlierVersions[id] ?? [])];
  const wanted = versions.find((item) => item?.id === versionId);
  return wanted ? Response.json(wanted) : notFound();
}

/** core-api's workspace service routes over `state`; undefined for anyone else's path. */
export function servicesRoute(state: ServiceState, method: string, url: URL, body: unknown): Response | undefined {
  const [match, workspaceId = '', serviceId, action, versionId] = PATH.exec(url.pathname) ?? [];
  if (!match) return undefined;
  const { searchParams: query } = url;
  // Each page's own calls are the only callers, so their bodies are the API client's.
  const fields = (body ?? {}) as Body;
  if (!serviceId) return method === 'POST' ? create(state, workspaceId, fields) : list(state, workspaceId, query);
  const found = state.services.find((item) => item.id === serviceId && item.workspaceId === workspaceId);
  if (!found) return notFound();
  if (method === 'DELETE') {
    const at = { versionId: query.get('versionId') ?? '', revision: Number(query.get('revision')) };
    return action === 'draft' ? openStep(state, found, 'discard', at) : remove(state, found, at);
  }
  if (method === 'PUT' && action === 'draft') return saveDraft(state, found, fields);
  if (method === 'POST' && action) return takeStep(state, found, action, fields);
  if (action === 'history') return history(state, serviceId, query);
  if (action === 'versions') return oneVersion(state, found, versionId);
  return action ? undefined : Response.json(found);
}
