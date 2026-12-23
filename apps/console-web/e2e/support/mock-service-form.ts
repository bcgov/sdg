import type { Page, Request } from '@playwright/test';

import { mockServices } from './mock-services';
import { HOUSING } from './mock-workspace-members';

const AT = '2026-12-01T18:00:00.000Z';
const text = (en: string) => ({ en });
const entry = (id: string, en: string) => ({ id, prefLabel: text(en), retired: false });
type Entry = ReturnType<typeof entry>;

const LISTS = {
  regions: [entry('british-columbia', 'British Columbia'), entry('kootenay', 'Kootenay')],
  audiences: [entry('everyone', 'Everyone'), entry('students', 'Students'), entry('seniors', 'Seniors')],
  accessTypes: [entry('online', 'Online'), entry('phone', 'Phone')],
  eligibilityTypes: [entry('age', 'Age'), entry('residency', 'Residency')],
  documentTypes: [entry('passport', 'Passport'), entry('proof-of-address', 'Proof of address')],
  resultTypes: [entry('permit', 'Permit'), entry('licence', 'Licence')],
  events: [entry('moving', 'Moving'), entry('having-a-child', 'Having a child')],
  organizationTypes: [entry('ministry', 'Ministry'), entry('crown-corporation', 'Crown corporation')],
};

const organization = (id: string, name: string, type: Entry) => ({
  id,
  prefLabel: text(name),
  altLabel: [],
  classification: { id: type.id, prefLabel: type.prefLabel },
  spatial: { id: 'british-columbia', prefLabel: text('British Columbia') },
  subOrganizationOf: null,
  description: null,
  homepage: null,
  contactPoint: { telephone: null, email: null, contactPage: null },
  sdg: { registryId: null, retiredAt: null, createdAt: AT, updatedAt: AT },
});
const [MINISTRY, CROWN] = LISTS.organizationTypes;
const ORGANIZATIONS = [
  organization('org-1', 'BC Housing', CROWN!),
  organization('org-2', 'Ministry of Housing', MINISTRY!),
];

/** What a save sends; the page checks the rest. */
export interface SentDraft {
  readonly versionId: string;
  readonly revision: number;
  readonly content: Record<string, unknown>;
}

/** What the page did: its saves, and whether the next one finds the session ended. */
export interface ServiceFormMock {
  readonly saves: SentDraft[];
  signedIn: boolean;
}

const EMPTY = {
  name: text('Bike storage'),
  description: null,
  hasCompetentAuthority: [],
  addressee: [],
  hasChannel: [],
  holdsRequirement: [],
  hasInputType: [],
  hasCost: [],
  processingTime: null,
  produces: [],
  contactPoint: [],
  spatial: [],
  hasLegalResource: [],
  isGroupedBy: [],
  relatedService: [],
  sdg: { answers: { holdsRequirement: null, hasInputType: null, hasCost: null } },
};
const NEEDED = ['description', 'hasCompetentAuthority', 'addressee', 'holdsRequirement', 'hasInputType', 'hasCost'];

/** The one draft, saved over and over. Its answer keeps only the name: the form doesn't read the rest of it back. */
class DraftMock implements ServiceFormMock {
  readonly saves: SentDraft[] = [];
  signedIn = true;

  read() {
    const last = this.saves.at(-1)?.content;
    const open = {
      id: 'bikes-1',
      revision: this.saves.length + 1,
      state: 'draft',
      returnComment: null,
      createdBy: null,
      editedBy: null,
      createdAt: AT,
      updatedAt: AT,
      publishedAt: null,
      missing: last ? [] : [...NEEDED, 'hasChannel'],
      content: { ...EMPTY, name: last?.['name'] ?? EMPTY.name },
    };
    return {
      id: 'bikes',
      workspaceId: HOUSING.id,
      sourceType: 'manual',
      status: 'unpublished',
      state: 'draft',
      deletable: true,
      open,
      published: null,
      firstPublishedAt: null,
      createdAt: AT,
      updatedAt: AT,
    };
  }

  answer(request: Request) {
    if (!this.signedIn) return { status: 401, json: { statusCode: 401, message: 'Unauthorized' } };
    if (request.method() === 'PUT') {
      const sent: SentDraft = request.postDataJSON();
      if (sent.revision !== this.saves.length + 1) {
        return { status: 409, json: { statusCode: 409, message: 'Changed', reason: 'draft-changed' } };
      }
      this.saves.push(sent);
    }
    return { json: this.read() };
  }
}

/** The draft "Bike storage" in Housing Supports, open to edit, with what its form chooses from. */
export async function mockServiceForm(page: Page): Promise<ServiceFormMock> {
  await mockServices(page, 'admin');
  const draft = new DraftMock();
  const path = `/api/v1/console/workspaces/${HOUSING.id}/services/bikes`;
  await page.route(
    ({ pathname }) => pathname === path || pathname === `${path}/draft`,
    (route) => route.fulfill(draft.answer(route.request())),
  );
  await page.route('**/api/v1/console/code-lists', (route) => route.fulfill({ json: LISTS }));
  await page.route(
    ({ pathname }) => pathname === '/api/v1/console/organizations',
    (route) => route.fulfill({ json: { items: ORGANIZATIONS, total: ORGANIZATIONS.length, limit: 100, offset: 0 } }),
  );
  await page.route(
    ({ pathname }) => pathname === '/api/v1/shared/services',
    (route) =>
      route.fulfill({
        json: { items: [{ id: 'svc-9', name: text('Bike lane requests') }], total: 1, limit: 20, offset: 0 },
      }),
  );
  await page.route('**/api/auth/keep-alive', (route) => route.fulfill({ json: { idleExpiresAt: null } }));
  return draft;
}
