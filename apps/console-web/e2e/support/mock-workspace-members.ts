import type { Page, Route } from '@playwright/test';

import { admin, mockSession } from './mock-console-api';

export const HOUSING = { id: '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f', name: 'Housing Supports' };

export interface MockMember {
  principalId: string;
  displayName: string;
  email: string | null;
  role: 'admin' | 'editor' | 'viewer';
  pending: 'access' | 'removal' | null;
}

const person = (principalId: string, displayName: string, email: string) => ({ principalId, displayName, email });
export const ADA = person(admin.id, admin.name, admin.email);
export const PRIYA = person('1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f', 'Priya Sharma', 'priya@gov.bc.ca');
export const PAT = person('2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a', 'Pat Morgan', 'pat@gov.bc.ca');

const WORKSPACE = `/api/v1/console/workspaces/${HOUSING.id}`;
const AT = '2026-11-01T17:00:00.000Z';

function read(members: readonly MockMember[]) {
  return {
    ...HOUSING,
    description: 'Rent supplements and housing help',
    status: 'active',
    sync: 'synced',
    readOnly: false,
    admins: members
      .filter((row) => row.role === 'admin')
      .map(({ principalId, displayName }) => ({ principalId, displayName })),
    memberCount: members.length,
    createdBy: { principalId: admin.id, displayName: admin.name },
    createdAt: AT,
    updatedAt: AT,
  };
}

function answer(route: Route, members: MockMember[]): Promise<void> {
  const request = route.request();
  const { pathname } = new URL(request.url());
  const body: unknown = request.postDataJSON();
  const get = (name: string): unknown => (typeof body === 'object' && body !== null ? Reflect.get(body, name) : null);
  if (pathname === WORKSPACE) return route.fulfill({ json: read(members) });
  if (pathname === `${WORKSPACE}/services`) {
    return route.fulfill({ json: { items: [], total: 0, limit: 20, offset: 0 } });
  }
  if (pathname === `${WORKSPACE}/members/people`) {
    const query = String(get('query')).toLowerCase();
    const results = [ADA, PRIYA, PAT]
      .filter(({ displayName }) => displayName.toLowerCase().includes(query))
      .map(({ principalId, displayName, email }) => ({
        principalId,
        displayName,
        email,
        member: members.some((row) => row.principalId === principalId),
      }));
    return route.fulfill({ json: { results, more: false } });
  }
  if (pathname === `${WORKSPACE}/members` && request.method() === 'POST') {
    const found = [PRIYA, PAT].find(({ principalId }) => principalId === get('principalId'))!;
    const added: MockMember = { ...found, role: get('role') === 'editor' ? 'editor' : 'viewer', pending: null };
    members.push(added);
    return route.fulfill({ status: 201, json: { changed: true, member: added } });
  }
  const items = members.toSorted((a, b) => a.displayName.localeCompare(b.displayName));
  return route.fulfill({ json: { items, total: items.length, limit: 20, offset: 0, readOnly: false } });
}

/**
 * Ada signed in as `role` in Housing Supports beside `others`, with its read, members list, people search and add
 * answered in the browser.
 */
export async function mockHousingMembers(page: Page, role: MockMember['role'], others: MockMember[]): Promise<void> {
  const members: MockMember[] = [{ ...ADA, role, pending: null }, ...others];
  await mockSession(page, () => true, {
    isPlatformAdmin: false,
    workspaces: [{ ...HOUSING, role, viaPlatform: false, memberRole: role }],
  });
  await page.route(
    (url) => url.pathname === WORKSPACE || url.pathname.startsWith(`${WORKSPACE}/`),
    (route) => answer(route, members),
  );
}
