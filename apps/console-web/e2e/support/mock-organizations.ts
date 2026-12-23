import type { Page, Route } from '@playwright/test';

import { mockSession } from './mock-console-api';

const ORGANIZATIONS = '/api/v1/console/organizations';
const AT = '2026-12-01T17:00:00.000Z';

const entry = (id: string, en: string) => ({ id, prefLabel: { en }, retired: false });
const CODE_LISTS = {
  regions: [entry('british-columbia', 'British Columbia'), entry('kootenay', 'Kootenay')],
  audiences: [],
  accessTypes: [],
  eligibilityTypes: [],
  documentTypes: [],
  resultTypes: [],
  events: [],
  organizationTypes: [entry('ministry', 'Ministry')],
};

function organization(id: string, name: string, regionId = 'british-columbia') {
  const { prefLabel } = CODE_LISTS.regions.find((region) => region.id === regionId)!;
  return {
    id,
    prefLabel: { en: name },
    altLabel: [],
    classification: null,
    spatial: { id: regionId, prefLabel },
    subOrganizationOf: null,
    description: null,
    homepage: null,
    contactPoint: { telephone: null, email: null, contactPage: null },
    sdg: { registryId: null, retiredAt: null as string | null, createdAt: AT, updatedAt: AT },
  };
}
type MockOrganization = ReturnType<typeof organization>;

const read = (from: unknown, key: string): unknown =>
  typeof from === 'object' && from !== null ? Reflect.get(from, key) : undefined;

function answer(route: Route, organizations: MockOrganization[]): Promise<void> {
  const request = route.request();
  const { pathname, searchParams } = new URL(request.url());
  const [id, action] = pathname.slice(ORGANIZATIONS.length + 1).split('/');
  if (!id && request.method() === 'POST') {
    const body: unknown = request.postDataJSON();
    const name = String(read(read(body, 'prefLabel'), 'en'));
    const added = organization(`org-${organizations.length + 1}`, name, String(read(body, 'spatial')));
    organizations.push(added);
    return route.fulfill({ status: 201, json: added });
  }
  if (!id) {
    const show = searchParams.get('retired') ?? 'false';
    const items = organizations
      .filter(({ sdg }) => show === 'all' || (sdg.retiredAt !== null) === (show === 'true'))
      .toSorted((a, b) => a.prefLabel.en.localeCompare(b.prefLabel.en));
    const limit = Number(searchParams.get('limit') ?? 20);
    return route.fulfill({ json: { items, total: items.length, limit, offset: 0 } });
  }
  const found = organizations.find((item) => item.id === id);
  if (!found) return route.fulfill({ status: 404, json: { statusCode: 404, message: 'No such organization' } });
  if (action) found.sdg.retiredAt = action === 'retire' ? AT : null;
  return route.fulfill({ json: found });
}

/** A platform admin, the B.C. lists, and the organization routes over one ministry, answered in the browser. */
export async function mockOrganizations(page: Page): Promise<void> {
  const organizations = [organization('org-1', 'Ministry of Health')];
  await mockSession(page, () => true);
  await page.route('**/api/v1/console/code-lists', (route) => route.fulfill({ json: CODE_LISTS }));
  await page.route(
    (url) => url.pathname === ORGANIZATIONS || url.pathname.startsWith(`${ORGANIZATIONS}/`),
    (route) => answer(route, organizations),
  );
}
