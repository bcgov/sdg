import type { Page, Route } from '@playwright/test';

import { admin } from './mock-console-api';
import { HOUSING, mockHousingMembers, PAT, PRIYA } from './mock-workspace-members';

const text = (en: string) => ({ en });
const coded = (id: string, label: string) => ({ id, prefLabel: text(label) });
const person = ({ principalId, displayName }: typeof PAT) => ({ id: principalId, name: displayName });
const AT = '2026-12-01T18:00:00.000Z';

const EMPTY = {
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
const REQUIRED = [
  'description',
  'hasCompetentAuthority',
  'addressee',
  'holdsRequirement',
  'hasInputType',
  'hasCost',
  'hasChannel',
];

const FULL = {
  ...EMPTY,
  description: text(
    'Monthly help with rent for families who work and earn a low income.\n\n- Paid straight to your bank account\n- Reviewed once a year',
  ),
  hasCompetentAuthority: [{ ...coded('org-1', 'BC Housing'), homepage: 'https://www.bchousing.org', retired: false }],
  addressee: [coded('low-income', 'People with low incomes'), coded('families', 'Families')],
  hasChannel: [
    {
      type: coded('online', 'Online'),
      description: text('Apply with your BC Services Card.'),
      openingHours: null,
      sdg: { accessURL: 'https://www.bchousing.org/housing-assistance/rental-assistance/RAP' },
    },
    {
      type: coded('phone', 'Phone'),
      description: null,
      openingHours: text('Monday to Friday, 8:30 am to 4:30 pm'),
      sdg: { accessURL: null },
    },
  ],
  holdsRequirement: [
    { type: coded('residency', 'Residency'), description: text('You have lived in B.C. for the past 12 months.') },
  ],
  hasInputType: [{ type: coded('tax', 'Notice of assessment'), description: null, sdg: { customName: null } }],
  processingTime: 'P28D',
  contactPoint: [
    {
      hasTelephone: '604-433-2218',
      hasEmail: 'rent@example.gov.bc.ca',
      contactPage: null,
      openingHours: null,
      sdg: { purpose: null },
    },
  ],
  sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'none' } },
};

/** One version; `isReady` gives it every required section, and none of them otherwise. */
const version = (id: string, name: string, isReady: boolean) => ({
  id,
  revision: 1,
  state: 'draft',
  returnComment: null as string | null,
  createdBy: person(PAT),
  editedBy: person(PAT),
  createdAt: AT,
  updatedAt: AT,
  publishedAt: null as string | null,
  missing: isReady ? [] : REQUIRED,
  content: { name: text(name), ...(isReady ? FULL : EMPTY) },
});
type Version = ReturnType<typeof version>;

interface MockService {
  id: string;
  status: 'published' | 'unpublished';
  open: Version | null;
  published: Version | null;
}

const EVENT = { author: null, reason: null, before: null, after: null, versionId: null };

/** A few services and what is done to the first, answered as core-api would. */
class ServicesMock {
  readonly #services: MockService[] = [
    {
      id: 'rent',
      status: 'unpublished',
      open: { ...version('rent-1', 'Rental assistance', true), returnComment: 'Say how long the review takes.' },
      published: null,
    },
    { id: 'bikes', status: 'unpublished', open: version('bikes-1', 'Bike storage', false), published: null },
    {
      id: 'repairs',
      status: 'published',
      open: { ...version('repairs-2', 'Home repair grants', true), state: 'in_review' },
      published: { ...version('repairs-1', 'Home repair grants', true), state: 'published', publishedAt: AT },
    },
  ];
  readonly #events: Record<string, unknown>[] = [];

  constructor() {
    this.#record('created', { actor: { kind: 'principal', ...person(PAT) } });
    this.#record('submitted', { actor: { kind: 'principal', ...person(PAT) } });
    this.#record('returned', { reason: 'Say how long the review takes.' });
  }

  #record(kind: string, fields: object = {}): void {
    const id = this.#events.length + 1;
    const at = new Date(Date.parse(AT) + id * 3_600_000).toISOString();
    this.#events.unshift({
      ...EVENT,
      id,
      kind,
      at,
      actor: { kind: 'principal', id: admin.id, name: admin.name },
      ...fields,
    });
  }

  #openState({ open }: MockService) {
    if (open?.state !== 'draft') return open?.state ?? null;
    return open.returnComment === null ? 'draft' : 'returned';
  }

  #read(found: MockService) {
    const openState = this.#openState(found);
    return {
      ...found,
      workspaceId: HOUSING.id,
      sourceType: 'manual',
      state: found.status === 'published' ? 'published' : (openState ?? 'unpublished'),
      deletable: found.published === null,
      firstPublishedAt: found.published?.publishedAt ?? null,
      createdAt: AT,
      updatedAt: AT,
    };
  }

  #list(query: URLSearchParams) {
    const wanted = query.get('state');
    const items = this.#services
      .map((found) => {
        const { id, status, state, updatedAt } = this.#read(found);
        const { content, editedBy } = (found.open ?? found.published)!;
        return { id, name: content.name, state, status, openState: this.#openState(found), updatedAt, editedBy };
      })
      .filter(({ state, openState }) => wanted === null || wanted === state || wanted === openState)
      .toSorted((a, b) => a.name.en.localeCompare(b.name.en));
    return { items, total: items.length, limit: Number(query.get('limit') ?? 20), offset: 0 };
  }

  #step(found: MockService, step: string): void {
    const { open } = found;
    if (step === 'submit' && open) {
      Object.assign(open, { state: 'in_review', returnComment: null });
      this.#record('submitted');
    } else if (step === 'publish' && open) {
      Object.assign(found, {
        status: 'published',
        open: null,
        published: { ...open, state: 'published', publishedAt: AT },
      });
      this.#record('published', { author: open.editedBy, versionId: open.id });
    } else if (step === 'unpublish') {
      found.status = 'unpublished';
      this.#record('unpublished');
    }
  }

  answer(route: Route): Promise<void> {
    const url = new URL(route.request().url());
    const [, , , , , , , id, step, versionId] = url.pathname.split('/');
    if (id === undefined) return route.fulfill({ json: this.#list(url.searchParams) });
    const found = this.#services.find((each) => each.id === id);
    if (!found) return route.fulfill({ status: 404, json: { statusCode: 404, message: 'Not found' } });
    if (step === 'history') return route.fulfill({ json: { items: this.#events, older: null, newer: null } });
    if (step === 'versions') {
      const held = [found.open, found.published].find((each) => each?.id === versionId);
      return held ? route.fulfill({ json: held }) : route.fulfill({ status: 404, json: { statusCode: 404 } });
    }
    if (step !== undefined) this.#step(found, step);
    return route.fulfill({ json: this.#read(found) });
  }
}

/** Ada signed in as `role` in Housing Supports, whose services are read, submitted, published and unpublished here. */
export async function mockServices(page: Page, role: 'admin' | 'viewer'): Promise<void> {
  await mockHousingMembers(page, role, [{ ...PRIYA, role: 'admin', pending: null }]);
  const services = new ServicesMock();
  const path = `/api/v1/console/workspaces/${HOUSING.id}/services`;
  await page.route(
    ({ pathname }) => pathname === path || pathname.startsWith(`${path}/`),
    (route) => services.answer(route),
  );
}
