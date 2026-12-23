import type { CodeLists, ListEntry } from '../api/code-lists';
import type { NewOrganization, Organization } from '../api/organizations';

const ORGANIZATIONS = '/api/v1/console/organizations';
const CODE_LISTS = '/api/v1/console/code-lists';
const ONE = /^\/api\/v1\/console\/organizations\/([^/]+)(?:\/(retire|restore))?$/;
const AT = '2026-12-01T17:00:00.000Z';

const entry = (id: string, en: string, retired = false): ListEntry => ({ id, prefLabel: { en }, retired });

/** Enough of core-api's B.C. lists for the pages' tests. */
export const CODE_LISTS_FIXTURE: CodeLists = {
  regions: [
    entry('british-columbia', 'British Columbia'),
    entry('kootenay', 'Kootenay'),
    entry('old-region', 'Old Region', true),
  ],
  audiences: [entry('everyone', 'Everyone'), entry('students', 'Students')],
  accessTypes: [entry('online', 'Online'), entry('phone', 'Phone')],
  eligibilityTypes: [entry('age', 'Age'), entry('residency', 'Residency')],
  documentTypes: [entry('passport', 'Passport'), entry('proof-of-address', 'Proof of address')],
  resultTypes: [entry('permit', 'Permit'), entry('licence', 'Licence')],
  events: [entry('moving', 'Moving'), entry('having-a-child', 'Having a child')],
  organizationTypes: [
    entry('ministry', 'Ministry'),
    entry('crown-corporation', 'Crown corporation'),
    entry('old-type', 'Old type', true),
  ],
};

/** An organization as core-api reads it: a current ministry serving all of B.C. unless `overrides` say otherwise. */
export function organization(id: string, name: string, overrides: Partial<Organization> = {}): Organization {
  return {
    id,
    prefLabel: { en: name },
    altLabel: [],
    classification: { id: 'ministry', prefLabel: { en: 'Ministry' } },
    spatial: { id: 'british-columbia', prefLabel: { en: 'British Columbia' } },
    subOrganizationOf: null,
    description: null,
    homepage: null,
    contactPoint: { telephone: null, email: null, contactPage: null },
    sdg: { registryId: null, retiredAt: null, createdAt: AT, updatedAt: AT },
    ...overrides,
  };
}

export const retired = (found: Organization): Organization => ({ ...found, sdg: { ...found.sdg, retiredAt: AT } });

export interface OrganizationState {
  organizations: Organization[];
  codeLists: CodeLists;
}

const refusal = (statusCode: number, message: string | string[], extra: object = {}) =>
  Response.json({ statusCode, message, ...extra }, { status: statusCode });

const coded = (entries: readonly ListEntry[], id: string) => {
  const found = entries.find((item) => item.id === id)!;
  return { id: found.id, prefLabel: found.prefLabel };
};

/** `current` with a request's fields as core-api would answer them: codes with labels, the parent with its name. */
function apply(state: OrganizationState, current: Organization, body: Partial<NewOrganization>): Organization {
  const { classification, spatial, subOrganizationOf, ...plain } = body;
  const parent = state.organizations.find(({ id }) => id === subOrganizationOf);
  return {
    ...current,
    ...plain,
    ...(spatial === undefined ? {} : { spatial: coded(state.codeLists.regions, spatial) }),
    ...(classification === undefined
      ? {}
      : { classification: classification === null ? null : coded(state.codeLists.organizationTypes, classification) }),
    ...(subOrganizationOf === undefined
      ? {}
      : { subOrganizationOf: parent ? { id: parent.id, prefLabel: parent.prefLabel } : null }),
  };
}

const NAME_TAKEN = 'An organization with this name already exists';

function save(state: OrganizationState, saved: Organization, status: number): Response {
  const name = saved.prefLabel.en.toLowerCase();
  if (state.organizations.some((other) => other.id !== saved.id && other.prefLabel.en.toLowerCase() === name)) {
    return refusal(409, NAME_TAKEN, { error: 'Conflict', reason: 'name-taken', fields: { prefLabel: NAME_TAKEN } });
  }
  state.organizations = [...state.organizations.filter(({ id }) => id !== saved.id), saved];
  return Response.json(saved, { status });
}

function list({ organizations }: OrganizationState, query: URLSearchParams): Response {
  const q = query.get('q')?.toLowerCase() ?? '';
  const [show, classification] = [query.get('retired') ?? 'false', query.get('classification')];
  const sign = query.get('order') === 'desc' ? -1 : 1;
  const key = ({ prefLabel, classification: type }: Organization) =>
    query.get('sort') === 'classification' ? (type?.prefLabel.en ?? '') : prefLabel.en;
  const matching = organizations
    .filter(({ prefLabel, altLabel }) => [prefLabel, ...altLabel].some(({ en }) => en.toLowerCase().includes(q)))
    .filter(({ sdg }) => show === 'all' || (sdg.retiredAt !== null) === (show === 'true'))
    .filter((item) => classification === null || item.classification?.id === classification)
    .toSorted((a, b) => sign * key(a).localeCompare(key(b)) || a.id.localeCompare(b.id));
  const [limit, offset] = [Number(query.get('limit') ?? 20), Number(query.get('offset') ?? 0)];
  return Response.json({ items: matching.slice(offset, offset + limit), total: matching.length, limit, offset });
}

/** core-api's B.C. lists and organization routes over `state`; undefined for anyone else's path. */
export function organizationsRoute(state: OrganizationState, method: string, url: URL, body: unknown) {
  const { pathname, searchParams } = url;
  if (pathname === CODE_LISTS && method === 'GET') return Response.json(state.codeLists);
  // Each page's own calls are the only callers, so their bodies are the API client's types.
  const fields = (body ?? {}) as Partial<NewOrganization>;
  if (pathname === ORGANIZATIONS && method === 'GET') return list(state, searchParams);
  if (pathname === ORGANIZATIONS && method === 'POST') {
    const id = `00000000-0000-4000-b000-${String(state.organizations.length + 1).padStart(12, '0')}`;
    return save(state, apply(state, organization(id, ''), fields), 201);
  }
  const match = ONE.exec(pathname);
  if (!match) return undefined;
  const found = state.organizations.find(({ id }) => id === decodeURIComponent(match[1]!));
  if (!found) return refusal(404, 'No such organization', { error: 'Not Found' });
  if (match[2] && method === 'POST') {
    const retiredAt = match[2] === 'retire' ? AT : null;
    return save(state, { ...found, sdg: { ...found.sdg, retiredAt } }, 200);
  }
  if (method === 'PATCH') return save(state, apply(state, found, fields), 200);
  return method === 'GET' ? Response.json(found) : undefined;
}
