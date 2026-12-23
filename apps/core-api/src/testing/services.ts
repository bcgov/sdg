import { organizations, services, serviceVersions } from '@repo/database';
import { eq, sql } from 'drizzle-orm';

import type { ServiceContentInput } from '../services/service-content.schemas.js';
import type { ConsoleService } from '../services/services.schemas.js';
import type { TestApp } from './app.js';
import { WORKSPACES } from './workspaces.js';

export const servicesPath = (workspaceId: string, path = ''): string => `${WORKSPACES}/${workspaceId}/services${path}`;

/** A draft that fills in every section of R7 but related services, naming the organization: complete, so it can publish. */
export const fullContent = (organizationId: string): ServiceContentInput => ({
  name: { en: 'Camping pass' },
  description: { en: 'Reserve a site.\n\n- Tent sites\n- Trailer sites' },
  hasCompetentAuthority: [organizationId],
  addressee: ['visitors', 'everyone'],
  spatial: ['british-columbia'],
  isGroupedBy: ['moving'],
  hasChannel: [
    {
      type: 'online',
      description: { en: 'Book on the website' },
      openingHours: { en: 'Always open' },
      sdg: { accessURL: 'https://camping.example.ca/book' },
    },
    { type: 'phone' },
  ],
  holdsRequirement: [{ type: 'age', description: { en: '19 or older' } }, { type: 'residency' }],
  hasInputType: [
    { type: 'passport', description: { en: 'If you have one' } },
    { sdg: { customName: { en: 'Boat licence' } } },
  ],
  hasCost: [{ hasValue: 17.35, description: { en: 'Per night' } }, { description: { en: 'Firewood is extra' } }],
  processingTime: 'P10D',
  produces: [{ type: 'permit', name: { en: 'Camping permit' }, description: { en: 'Sent by email' } }],
  contactPoint: [
    {
      hasTelephone: '1-800-555-0100',
      hasEmail: 'camping@example.ca',
      contactPage: 'https://camping.example.ca/contact',
      openingHours: { en: 'Weekdays, 9 to 5' },
      sdg: { purpose: { en: 'Booking help' } },
    },
  ],
  hasLegalResource: [
    { name: { en: 'Park Act' }, url: 'https://laws.example.ca/park-act' },
    { name: { en: 'Bylaw 5' } },
  ],
  sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
});

/** Creates a service through the API as `token`, with only a name. */
export async function createService(
  t: TestApp,
  token: string,
  workspaceId: string,
  name = 'Camping pass',
): Promise<ConsoleService> {
  const res = await t
    .http()
    .post(servicesPath(workspaceId))
    .set('Authorization', `Bearer ${token}`)
    .send({ name: { en: name } });
  if (res.status !== 201) throw new Error(`Creating ${name}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** The version and revision of the service's open version, as every action on a draft sends them. */
export function openVersion({ open }: ConsoleService): { versionId: string; revision: number } {
  if (open === null) throw new Error('The service has no open version');
  return { versionId: open.id, revision: open.revision };
}

/** Saves the service's open draft through the API as `token`. */
export async function saveDraft(
  t: TestApp,
  token: string,
  service: ConsoleService,
  content: ServiceContentInput,
): Promise<ConsoleService> {
  const res = await t
    .http()
    .put(servicesPath(service.workspaceId, `/${service.id}/draft`))
    .set('Authorization', `Bearer ${token}`)
    .send({ ...openVersion(service), content });
  if (res.status !== 200) throw new Error(`Saving the draft: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Publishes the service's open version straight in the database, complete or not, with no event. */
export async function publishDirectly(t: TestApp, service: ConsoleService): Promise<void> {
  const { versionId } = openVersion(service);
  const publishedAt = new Date();
  await t.database.db.transaction(async (tx) => {
    if (service.published !== null) {
      await tx.update(serviceVersions).set({ state: 'superseded' }).where(eq(serviceVersions.id, service.published.id));
    }
    await tx.update(serviceVersions).set({ state: 'published', publishedAt }).where(eq(serviceVersions.id, versionId));
    await tx
      .update(services)
      .set({
        status: 'published',
        publishedVersionId: versionId,
        firstPublishedAt: sql`coalesce(${services.firstPublishedAt}, ${publishedAt.toISOString()}::timestamptz)`,
      })
      .where(eq(services.id, service.id));
  });
}

/** Takes a published service off the portal straight in the database, with no event. */
export async function unpublishDirectly(t: TestApp, serviceId: string): Promise<void> {
  await t.database.db.update(services).set({ status: 'unpublished' }).where(eq(services.id, serviceId));
}

/** Adds an organization to name on services: its id. */
export async function createOrganization(t: TestApp, name: string): Promise<string> {
  const [row] = await t.database.db
    .insert(organizations)
    .values({ name: { en: name }, spatial: 'british-columbia', homepage: 'https://org.example.ca' })
    .returning({ id: organizations.id });
  if (!row) throw new Error(`Inserting ${name} returned nothing`);
  return row.id;
}

/** The steps of a service's lifecycle that act on its open version. */
export type OpenVersionStep = 'submit' | 'withdraw' | 'return' | 'publish';

/** Takes a step on the service's open version through the API as `token`; fails the test unless it worked. */
export async function takeStep(
  t: TestApp,
  token: string,
  service: ConsoleService,
  step: OpenVersionStep,
  extra: { comment?: string } = {},
): Promise<ConsoleService> {
  const res = await t
    .http()
    .post(servicesPath(service.workspaceId, `/${service.id}/${step}`))
    .set('Authorization', `Bearer ${token}`)
    .send({ ...openVersion(service), ...extra });
  if (res.status !== 200) throw new Error(`Taking the step ${step}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
