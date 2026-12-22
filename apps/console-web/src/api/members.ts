import { apiRequest } from './http';
import { expectShape, isNullableString, isNumberedPage, isObject, isString, oneOf, queryString } from './shapes';
import { WORKSPACE_ROLES, WORKSPACES_PATH, type WorkspaceRole } from './workspaces';

/**
 * A workspace member (R17, KTD3): their one role, and whether OpenFGA has it yet. `access`: saved but not yet applied,
 * so they can't open the workspace yet. `removal`: removed (or left) but not yet applied, so they keep their old access.
 */
export interface Member {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly role: WorkspaceRole;
  readonly pending: 'access' | 'removal' | null;
}

/** A page of members; `readOnly` while the workspace is archived (only a platform admin reads it then, KTD13). */
export interface MemberPage {
  readonly items: readonly Member[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly readOnly: boolean;
}

/** The members list's search (name or email), sort (`name`, `email` or `role`) and page. */
export interface MemberListQuery {
  readonly limit: number;
  readonly offset: number;
  readonly q?: string;
  readonly sort?: string;
  readonly order?: 'asc' | 'desc';
}

/** A change's answer: whether it changed anything, and the member afterwards, or null once they are no longer one. */
export interface MemberChange {
  readonly changed: boolean;
  readonly member: Member | null;
}

/** Someone who signed in to the console (KTD18); `member` when already in the workspace, so they can't be picked. */
export interface MemberCandidate {
  readonly principalId: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly member: boolean;
}

export interface MemberCandidates {
  readonly results: readonly MemberCandidate[];
  readonly more: boolean;
}

const isMember = (value: unknown): value is Member =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  oneOf(WORKSPACE_ROLES, value['role']) &&
  oneOf(['access', 'removal', null], value['pending']);

const isMemberPage = (value: unknown): value is MemberPage =>
  isNumberedPage(value, isMember) && isObject(value) && typeof value['readOnly'] === 'boolean';

const isMemberChange = (value: unknown): value is MemberChange =>
  isObject(value) && typeof value['changed'] === 'boolean' && (value['member'] === null || isMember(value['member']));

const isCandidate = (value: unknown): value is MemberCandidate =>
  isObject(value) &&
  isString(value['principalId']) &&
  isString(value['displayName']) &&
  isNullableString(value['email']) &&
  typeof value['member'] === 'boolean';

const isCandidates = (value: unknown): value is MemberCandidates =>
  isObject(value) &&
  Array.isArray(value['results']) &&
  value['results'].every(isCandidate) &&
  typeof value['more'] === 'boolean';

const membersPath = (workspaceId: string, rest = '') =>
  `${WORKSPACES_PATH}/${encodeURIComponent(workspaceId)}/members${rest}`;
const memberPath = (workspaceId: string, principalId: string) =>
  membersPath(workspaceId, `/${encodeURIComponent(principalId)}`);

export async function listMembers(workspaceId: string, query: MemberListQuery): Promise<MemberPage> {
  const search = queryString({ ...query });
  return expectShape(await apiRequest(`${membersPath(workspaceId)}?${search}`), isMemberPage);
}

export async function addMember(workspaceId: string, principalId: string, role: WorkspaceRole): Promise<MemberChange> {
  const body = { principalId, role };
  return expectShape(await apiRequest(membersPath(workspaceId), { method: 'POST', body }), isMemberChange);
}

export async function changeMemberRole(
  workspaceId: string,
  principalId: string,
  role: WorkspaceRole,
): Promise<MemberChange> {
  const answer = await apiRequest(memberPath(workspaceId, principalId), { method: 'PUT', body: { role } });
  return expectShape(answer, isMemberChange);
}

export async function removeMember(workspaceId: string, principalId: string): Promise<MemberChange> {
  return expectShape(await apiRequest(memberPath(workspaceId, principalId), { method: 'DELETE' }), isMemberChange);
}

export async function leaveWorkspace(workspaceId: string): Promise<MemberChange> {
  return expectShape(await apiRequest(membersPath(workspaceId, '/leave'), { method: 'POST' }), isMemberChange);
}

/** People who signed in to the console matching `query` (2 characters or more), in the body to keep it out of logs. */
export async function searchMemberCandidates(workspaceId: string, query: string): Promise<MemberCandidates> {
  const answer = await apiRequest(membersPath(workspaceId, '/people'), { method: 'POST', body: { query } });
  return expectShape(answer, isCandidates);
}

export const memberKeys = {
  all: (workspaceId: string) => ['console', 'workspaces', workspaceId, 'members'] as const,
  list: (workspaceId: string, query: MemberListQuery) => [...memberKeys.all(workspaceId), 'list', query] as const,
  candidates: (workspaceId: string, query: string) => [...memberKeys.all(workspaceId), 'people', query] as const,
};
