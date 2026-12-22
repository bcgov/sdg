import type { Member } from '../api/members';
import type { MyWorkspaces, Workspace, WorkspaceRole } from '../api/workspaces';

/** Someone who signed in to the console, whom the add dialog's search can find. */
export interface FakePerson {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
}

export const PRIYA: FakePerson = {
  principalId: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
  displayName: 'Priya Sharma',
  email: 'priya@gov.bc.ca',
};
export const PAT: FakePerson = {
  principalId: '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a',
  displayName: 'Pat Morgan',
  email: 'pat@gov.bc.ca',
};
export const TAYLOR: FakePerson = {
  principalId: '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b',
  displayName: 'Taylor Wong',
  email: 'taylor@gov.bc.ca',
};

export function member(person: FakePerson, role: WorkspaceRole, pending: Member['pending'] = null): Member {
  return { ...person, role, pending };
}

/** The member routes' state: each workspace's members, the console's people, and whether OpenFGA takes changes. */
export interface MemberState {
  myWorkspaces: MyWorkspaces;
  workspaces: Workspace[];
  members: Record<string, Member[]>;
  people: FakePerson[];
  /** While true, a change saves but stays pending (R4, AE6, AE8). */
  syncFails: boolean;
  /** The caller's principal id, whom `leave` removes. */
  readonly callerId: string;
}

const MEMBERS = /^\/api\/v1\/console\/workspaces\/([^/]+)\/members(?:\/([^/]+))?$/;

const refusal = (statusCode: number, error: string, message: string, reason?: string) =>
  Response.json({ statusCode, error, message, ...(reason ? { reason } : {}) }, { status: statusCode });
const lastAdmin = () => refusal(409, 'Conflict', 'A workspace needs at least one admin', 'last-admin');
const notMember = () => refusal(404, 'Not Found', 'No such member');

const field = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
/** A body field that is a string, else undefined. */
const text = (body: unknown, name: string): string | undefined => {
  const value = field(body, name);
  return typeof value === 'string' ? value : undefined;
};
const ROLES: readonly WorkspaceRole[] = ['admin', 'editor', 'viewer'];
const roleOf = (body: unknown): WorkspaceRole | undefined => ROLES.find((role) => role === field(body, 'role'));

const ROLE_ORDER: Readonly<Record<WorkspaceRole, number>> = { admin: 0, editor: 1, viewer: 2 };

/** core-api's list: search by name or email, sort by name, email or role, ties by principal id, a numbered page. */
function listPage(state: MemberState, workspace: Workspace, query: URLSearchParams): Response {
  const q = (query.get('q') ?? '').toLowerCase();
  const sort = query.get('sort') ?? 'name';
  const sign = query.get('order') === 'desc' ? -1 : 1;
  const value = (row: Member) =>
    sort === 'role' ? String(ROLE_ORDER[row.role]) : sort === 'email' ? (row.email ?? '') : row.displayName;
  const rows = (state.members[workspace.id] ?? [])
    .filter((row) => `${row.displayName}\n${row.email ?? ''}`.toLowerCase().includes(q))
    .toSorted((a, b) => sign * value(a).localeCompare(value(b)) || a.principalId.localeCompare(b.principalId));
  const limit = Number(query.get('limit') ?? 20);
  const offset = Math.min(Number(query.get('offset') ?? 0), Math.max(0, Math.ceil(rows.length / limit) - 1) * limit);
  const items = rows.slice(offset, offset + limit);
  return Response.json({ items, total: rows.length, limit, offset, readOnly: workspace.readOnly });
}

/** Keeps the caller's own entry in `console/me/workspaces` in step with their row: a new role, or gone once removed. */
function syncCaller(state: MemberState, workspaceId: string, active: readonly Member[]): void {
  const own = active.find((row) => row.principalId === state.callerId);
  const workspaces = state.myWorkspaces.workspaces.flatMap((entry) => {
    if (entry.id !== workspaceId) return [entry];
    if (!own) return entry.viaPlatform ? [entry] : [];
    return [{ ...entry, role: entry.viaPlatform ? entry.role : own.role, memberRole: own.role }];
  });
  state.myWorkspaces = { ...state.myWorkspaces, workspaces };
}

/** Keeps the workspace read's admins and member count in step with its active members, as core-api does. */
function writeMembers(state: MemberState, workspaceId: string, rows: Member[]): void {
  state.members[workspaceId] = rows;
  const active = rows.filter((row) => row.pending !== 'removal');
  syncCaller(state, workspaceId, active);
  state.workspaces = state.workspaces.map((workspace) =>
    workspace.id === workspaceId
      ? {
          ...workspace,
          memberCount: active.length,
          admins: active
            .filter((row) => row.role === 'admin')
            .map(({ principalId, displayName }) => ({ principalId, displayName })),
        }
      : workspace,
  );
}

const isLastAdmin = (rows: readonly Member[], target: Member) =>
  target.role === 'admin' && rows.filter((row) => row.role === 'admin' && row.pending !== 'removal').length === 1;

function add(state: MemberState, workspaceId: string, body: unknown): Response {
  const rows = state.members[workspaceId] ?? [];
  const person = state.people.find(({ principalId }) => principalId === field(body, 'principalId'));
  if (!person) return refusal(409, 'Conflict', 'Only a console user can be added', 'not-console-principal');
  if (rows.some(({ principalId }) => principalId === person.principalId)) {
    return refusal(409, 'Conflict', 'Already a member', 'already-member');
  }
  const role = roleOf(body) ?? 'viewer';
  const added = member(person, role, state.syncFails ? 'access' : null);
  writeMembers(state, workspaceId, [...rows, added]);
  return Response.json({ changed: true, member: added }, { status: 201 });
}

function changeRole(state: MemberState, workspaceId: string, principalId: string, body: unknown): Response {
  const rows = state.members[workspaceId] ?? [];
  const target = rows.find((row) => row.principalId === principalId && row.pending !== 'removal');
  if (!target) return notMember();
  const role = roleOf(body);
  if (!role) return refusal(400, 'Bad Request', 'Unknown role');
  if (role === target.role) return Response.json({ changed: false, member: target });
  if (isLastAdmin(rows, target)) return lastAdmin();
  const changed: Member = { ...target, role, pending: state.syncFails ? 'access' : null };
  writeMembers(
    state,
    workspaceId,
    rows.map((row) => (row === target ? changed : row)),
  );
  return Response.json({ changed: true, member: changed });
}

function remove(state: MemberState, workspaceId: string, principalId: string): Response {
  const rows = state.members[workspaceId] ?? [];
  const target = rows.find((row) => row.principalId === principalId && row.pending !== 'removal');
  if (!target) return notMember();
  if (isLastAdmin(rows, target)) return lastAdmin();
  const left: Member | null = state.syncFails ? { ...target, pending: 'removal' } : null;
  const next = rows.flatMap((row) => (row !== target ? [row] : left ? [left] : []));
  writeMembers(state, workspaceId, next);
  return Response.json({ changed: true, member: left });
}

function people(state: MemberState, workspaceId: string, body: unknown): Response {
  const query = (text(body, 'query') ?? '').toLowerCase();
  const rows = state.members[workspaceId] ?? [];
  const results = state.people
    .filter((person) => `${person.displayName}\n${person.email ?? ''}`.toLowerCase().includes(query))
    .map(({ principalId, displayName, email }) => ({
      principalId,
      displayName,
      email,
      member: rows.some((row) => row.principalId === principalId),
    }));
  return Response.json({ results, more: false });
}

/** The changes under `…/members/:sub`: `leave` and `people` (POST), a role change (PUT) and a removal (DELETE). */
function memberRoute(state: MemberState, method: string, workspaceId: string, sub: string, body: unknown) {
  if (sub === 'leave' && method === 'POST') return remove(state, workspaceId, state.callerId);
  if (sub === 'people' && method === 'POST') return people(state, workspaceId, body);
  if (method === 'PUT') return changeRole(state, workspaceId, sub, body);
  if (method === 'DELETE') return remove(state, workspaceId, sub);
  return undefined;
}

/**
 * core-api's workspace member routes (U9) in memory: the list, add (viewer by default, 409 `already-member`), role
 * change and removal (409 `last-admin` for the only active admin), leave and the people search. While `syncFails`, a
 * change answers and lists pending; `settleMembers` lands them, as the sync job does.
 */
export function membersRoute(state: MemberState, method: string, url: URL, body: unknown): Response | undefined {
  const match = MEMBERS.exec(url.pathname);
  if (!match) return undefined;
  const workspaceId = decodeURIComponent(match[1]!);
  const workspace = state.workspaces.find(({ id }) => id === workspaceId);
  if (!workspace) return refusal(404, 'Not Found', `No workspace ${workspaceId}`);
  const sub = match[2] === undefined ? undefined : decodeURIComponent(match[2]);
  if (sub === undefined) {
    if (method === 'GET') return listPage(state, workspace, url.searchParams);
    return method === 'POST' ? add(state, workspaceId, body) : undefined;
  }
  return memberRoute(state, method, workspaceId, sub, body);
}

/** The sync job landing every pending change: access pending clears, and a pending removal goes from the list. */
export function settleMembers(state: MemberState): void {
  for (const [workspaceId, rows] of Object.entries(state.members)) {
    writeMembers(
      state,
      workspaceId,
      rows.flatMap((row) => (row.pending === 'removal' ? [] : [{ ...row, pending: null }])),
    );
  }
}

const WORKSPACE = /^\/api\/v1\/console\/workspaces\/([^/]+)$/;

/** core-api's PATCH of a workspace's name and description (R14): 409 `name-taken` (any case) with a `name` error. */
export function workspaceEditRoute(state: MemberState, method: string, pathname: string, body: unknown) {
  const match = WORKSPACE.exec(pathname);
  if (!match || method !== 'PATCH') return undefined;
  const id = decodeURIComponent(match[1]!);
  const found = state.workspaces.find((workspace) => workspace.id === id);
  if (!found) return refusal(404, 'Not Found', `No workspace ${id}`);
  const name = (text(body, 'name') ?? found.name).trim();
  if (state.workspaces.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase())) {
    const message = 'A workspace with this name already exists';
    return Response.json(
      { statusCode: 409, error: 'Conflict', message, reason: 'name-taken', fields: { name: message } },
      { status: 409 },
    );
  }
  const description = (text(body, 'description') ?? found.description ?? '').trim() || null;
  const edited: Workspace = { ...found, name, description };
  state.workspaces = state.workspaces.map((workspace) => (workspace.id === id ? edited : workspace));
  return Response.json(edited);
}
