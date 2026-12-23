import {
  roleAssignmentEvents,
  workspaceMembers,
  workspaces,
  type Workspace,
  type WorkspaceMember,
} from '@repo/database';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient, ReadResult, TupleKey } from './openfga.client.js';
import { isWorkspaceRole, principalIdOf, roleNamed, workspaceRoleOf, type WorkspaceRoleName } from './roles.js';
import type { Finding, ScopeSummary } from './sync-findings.js';
import { missingChanges } from './sync-target.js';
import { isWorkspaceTuple, workspaceObject, workspaceTuples } from './sync-workspace.js';

/** `<workspaceId> <principalId>` for each workspace role change in flight (stale ones were settled first). */
async function inFlight(db: Database): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ objectId: roleAssignmentEvents.objectId, principalId: roleAssignmentEvents.subjectPrincipalId })
    .from(roleAssignmentEvents)
    .where(and(eq(roleAssignmentEvents.objectType, 'workspace'), eq(roleAssignmentEvents.status, 'pending')));
  return new Set(rows.map(({ objectId, principalId }) => `${objectId} ${principalId}`));
}

/** The workspace role a member tuple names, or null for anything else on the workspace. */
const tupleRole = (tuple: TupleKey, workspaceId: string): WorkspaceRoleName | null => {
  const role = roleNamed(tuple.relation, 'workspace', workspaceId);
  return role !== null && isWorkspaceRole(role) ? role : null;
};

function workspaceFindings(workspace: Workspace, tuples: readonly TupleKey[]): Finding[] {
  const object = workspaceObject(workspace.id);
  if (workspace.sync === 'pending') {
    return [
      {
        kind: 'pending',
        role: null,
        object,
        principal: '',
        detail: `${workspace.status} workspace waiting for OpenFGA`,
      },
    ];
  }
  const { writes = [], deletes = [] } = missingChanges(tuples.filter(isWorkspaceTuple), workspaceTuples(workspace));
  const fix = { kind: 'workspace' as const, workspaceId: workspace.id };
  const finding = (detail: string): Finding => ({
    kind: 'workspace-tuple',
    role: null,
    object,
    principal: '',
    detail,
    fix,
  });
  return [
    ...writes.map((tuple) => finding(`${workspace.status} workspace; OpenFGA lacks its ${tuple.relation} tuple`)),
    ...deletes.map((tuple) => finding(`${workspace.status} workspace; OpenFGA holds its ${tuple.relation} tuple`)),
  ];
}

function memberFindings(
  workspaceId: string,
  principal: string,
  row: WorkspaceMember | undefined,
  held: WorkspaceRoleName[],
  waiting: boolean,
): Finding[] {
  const object = workspaceObject(workspaceId);
  if (row?.sync === 'pending' || waiting) {
    return [
      {
        kind: 'pending',
        role: row ? workspaceRoleOf(row.role) : null,
        object,
        principal,
        detail: 'membership waiting for OpenFGA',
      },
    ];
  }
  const saved = row?.state === 'active' ? workspaceRoleOf(row.role) : null;
  const fix = {
    kind: 'role' as const,
    target: { role: saved ?? held[0] ?? 'workspace-viewer', principalId: principal, objectId: workspaceId },
  };
  const extra = held.filter((role) => role !== saved);
  return [
    ...extra.map((role) => ({
      kind: 'tuple-without-row' as const,
      role,
      object,
      principal,
      detail: 'OpenFGA holds the tuple; no active row',
      fix,
    })),
    ...(saved && !held.includes(saved)
      ? [
          {
            kind: 'row-without-tuple' as const,
            role: saved,
            object,
            principal,
            detail: 'active row; OpenFGA has no tuple',
            fix,
          },
        ]
      : []),
  ];
}

/** Every finding on one workspace: its own tuples, then each member's. */
function scanOne(workspace: Workspace, rows: WorkspaceMember[], tuples: TupleKey[], waiting: Set<string>): Finding[] {
  const held = new Map<string, WorkspaceRoleName[]>();
  const findings = workspaceFindings(workspace, tuples);
  for (const tuple of tuples) {
    const role = tupleRole(tuple, workspace.id);
    if (role === null) continue;
    const principal = principalIdOf(tuple.user);
    if (principal === null) {
      const detail = 'OpenFGA holds the tuple for a user that is not a principal';
      findings.push({ kind: 'tuple-without-row', role, object: tuple.object, principal: tuple.user, detail });
      continue;
    }
    held.set(principal, [...(held.get(principal) ?? []), role]);
  }
  const byPrincipal = new Map(rows.map((row) => [row.principalId, row]));
  for (const principal of new Set([...byPrincipal.keys(), ...held.keys()])) {
    const isWaiting = waiting.has(`${workspace.id} ${principal}`);
    findings.push(
      ...memberFindings(workspace.id, principal, byPrincipal.get(principal), held.get(principal) ?? [], isWaiting),
    );
  }
  return findings;
}

/** How many workspaces' tuples the scan reads from OpenFGA at once. */
const READ_CONCURRENCY = 10;

/** Each workspace's tuples, in order, read a batch at a time; `unavailable` once any read is. */
async function readWorkspaces(client: AuthzClient, all: readonly Workspace[]): Promise<TupleKey[][] | 'unavailable'> {
  const tuples: TupleKey[][] = [];
  for (let start = 0; start < all.length; start += READ_CONCURRENCY) {
    const batch = all.slice(start, start + READ_CONCURRENCY);
    // oxlint-disable-next-line no-await-in-loop -- one batch at a time bounds the reads OpenFGA serves at once.
    const reads: ReadResult[] = await Promise.all(
      batch.map((workspace) => client.read({ object: workspaceObject(workspace.id) })),
    );
    for (const read of reads) {
      if (read.status !== 'ok') return 'unavailable';
      tuples.push(read.tuples);
    }
  }
  return tuples;
}

/**
 * Compares every workspace's tuples with its row and its members' rows. Workspace roles start in the tables,
 * so their drift is always fixed; a workspace's platform and archived tuples follow `workspaces.status`.
 */
export async function scanWorkspaces(
  db: Database,
  client: AuthzClient,
): Promise<{ findings: Finding[]; summary: ScopeSummary } | 'unavailable'> {
  const [all, members, waiting] = await Promise.all([
    db.select().from(workspaces).orderBy(workspaces.id),
    db.select().from(workspaceMembers),
    inFlight(db),
  ]);
  const reads = await readWorkspaces(client, all);
  if (reads === 'unavailable') return 'unavailable';
  const byWorkspace = Map.groupBy(members, ({ workspaceId }) => workspaceId);
  const findings: Finding[] = [];
  let tuples = 0;
  for (const [index, workspace] of all.entries()) {
    const read = reads[index] ?? [];
    tuples += read.length;
    findings.push(...scanOne(workspace, byWorkspace.get(workspace.id) ?? [], read, waiting));
  }
  const label = `workspaces (${all.length} workspace(s))`;
  return { findings, summary: { label, tuples, rows: members.length, tablesDecide: true, findings: findings.length } };
}
