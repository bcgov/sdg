import { CODE_LISTS } from '../../../src/code-lists/code-lists.js';
import type { ServiceContentInput } from '../../../src/services/service-content.schemas.js';
import type { TestApp } from '../../../src/testing/app.js';
import { createOrganization, createService, publishDirectly } from '../../../src/testing/services.js';

const ROWS = 15;

/** The longest text a field takes, as a language map. */
const text = (length: number) => ({ en: 'x'.repeat(length) });
const longest = (list: readonly { id: string }[]): string =>
  list.map(({ id }) => id).toSorted((a, b) => b.length - a.length)[0] ?? '';
const ids = (list: readonly { id: string }[]) => list.slice(0, ROWS).map(({ id }) => id);
const rows = <T>(row: T): T[] => Array.from({ length: ROWS }, () => row);

/** Runs `create` for each row in turn: each takes the workspace's lock. */
async function eachRow(create: (index: number) => Promise<string>): Promise<string[]> {
  return Array.from({ length: ROWS }, (_, index) => index).reduce<Promise<string[]>>(
    async (done, index) => [...(await done), await create(index)],
    Promise.resolve([]),
  );
}

/** Content at every limit: each text at its longest, each section with all its rows. */
export async function largestContent(t: TestApp, token: string, workspaceId: string): Promise<ServiceContentInput> {
  const url = `https://example.ca/${'x'.repeat(500 - 'https://example.ca/'.length)}`;
  const email = `${'x'.repeat(64)}@${'x'.repeat(60)}.${'x'.repeat(60)}.${'x'.repeat(60)}.ca`;
  return {
    name: text(150),
    description: text(5000),
    hasCompetentAuthority: await eachRow((index) => createOrganization(t, `Largest ${index}`)),
    addressee: ids(CODE_LISTS.audiences),
    spatial: ids(CODE_LISTS.regions),
    isGroupedBy: ids(CODE_LISTS.events),
    hasChannel: rows({
      type: longest(CODE_LISTS.accessTypes),
      description: text(500),
      openingHours: text(500),
      sdg: { accessURL: url },
    }),
    holdsRequirement: rows({ type: longest(CODE_LISTS.eligibilityTypes), description: text(500) }),
    hasInputType: rows({ type: null, description: text(500), sdg: { customName: text(150) } }),
    hasCost: rows({ hasValue: 99_999_999.99, description: text(500) }),
    processingTime: 'PT9999M',
    produces: rows({ type: longest(CODE_LISTS.resultTypes), name: text(150), description: text(500) }),
    contactPoint: rows({
      hasTelephone: '5'.repeat(50),
      hasEmail: email,
      contactPage: url,
      openingHours: text(500),
      sdg: { purpose: text(90) },
    }),
    hasLegalResource: rows({ name: text(150), url }),
    relatedService: await eachRow(async (index) => {
      const service = await createService(t, token, workspaceId, `Related ${index}`);
      await publishDirectly(t, service);
      return service.id;
    }),
    sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
  };
}
