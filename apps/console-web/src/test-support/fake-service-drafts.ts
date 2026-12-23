import type { ListEntry } from '../api/code-lists';
import type { ServiceContent, ServiceContentInput } from '../api/service-content';
import type { ConsoleService, VersionRef } from '../api/services';
import type { OrganizationState } from './fake-organizations';
import { missingFrom, service } from './service-fixtures';

const AT = '2026-12-10T18:30:00.000Z';

interface DraftState extends OrganizationState {
  services: ConsoleService[];
}

/** What a save sends, as far as the fake reads it. */
type SaveBody = Partial<VersionRef> & { readonly content?: ServiceContentInput };

const refusal = (statusCode: number, message: string | string[], reason?: string) =>
  Response.json({ statusCode, message, ...(reason ? { reason } : {}) }, { status: statusCode });

const coded = (entries: readonly ListEntry[], id: string) => {
  const { prefLabel } = entries.find((entry) => entry.id === id)!;
  return { id, prefLabel };
};

const list = (entries: readonly ListEntry[], ids: readonly string[]) => ids.map((id) => coded(entries, id));
const typed = <Row extends { type: string }>(entries: readonly ListEntry[], rows: readonly Row[]) =>
  rows.map((row) => Object.assign({}, row, { type: coded(entries, row.type) }));

/** The content sent as core-api answers it: codes with their labels, organizations and services with their names. */
function answered(state: DraftState, content: ServiceContentInput, before: ServiceContent): ServiceContent {
  const { codeLists } = state;
  return {
    ...content,
    addressee: list(codeLists.audiences, content.addressee),
    spatial: list(codeLists.regions, content.spatial),
    isGroupedBy: list(codeLists.events, content.isGroupedBy),
    hasChannel: typed(codeLists.accessTypes, content.hasChannel),
    holdsRequirement: typed(codeLists.eligibilityTypes, content.holdsRequirement),
    produces: typed(codeLists.resultTypes, content.produces),
    hasInputType: content.hasInputType.map(({ type, description, sdg }) => ({
      type: type === null ? null : coded(codeLists.documentTypes, type),
      description,
      sdg,
    })),
    hasCompetentAuthority: content.hasCompetentAuthority.map((id) => {
      const known = before.hasCompetentAuthority.find((held) => held.id === id);
      const { prefLabel, homepage } = known ?? state.organizations.find((item) => item.id === id)!;
      return { id, prefLabel, homepage, retired: known?.retired ?? false };
    }),
    relatedService: content.relatedService.map((id) => {
      const known = before.relatedService.find((held) => held.id === id);
      const found = state.services.find((item) => item.id === id)?.published;
      return known ?? { id, name: found!.content.name, available: true };
    }),
  };
}

/** The web addresses core-api would refuse (R32), by path. */
function refusedAddresses({ hasChannel, contactPoint, hasLegalResource }: ServiceContentInput): string[] {
  const addresses: [string, string | null][] = [
    ...hasChannel.map(({ sdg }, index): [string, string | null] => [
      `hasChannel.${index}.sdg.accessURL`,
      sdg.accessURL,
    ]),
    ...contactPoint.map(({ contactPage }, index): [string, string | null] => [
      `contactPoint.${index}.contactPage`,
      contactPage,
    ]),
    ...hasLegalResource.map(({ url }, index): [string, string | null] => [`hasLegalResource.${index}.url`, url]),
  ];
  return addresses
    .filter(([, url]) => url !== null && !url.startsWith('https://'))
    .map(([path]) => `${path}: Enter a web address that starts with https://`);
}

/** PUT …/draft: replaces the draft's content, unless it isn't the version and revision the caller read. */
export function saveDraft(state: DraftState, found: ConsoleService, body: SaveBody): Response {
  const { versionId, revision = 0, content } = body;
  const { id, workspaceId, open, published, status } = found;
  if (!open || open.id !== versionId || open.revision !== revision) return refusal(409, 'Changed', 'draft-changed');
  if (open.state === 'in_review') return refusal(409, 'In review', 'service-in-review');
  if (!content) return refusal(400, ['content: Required']);
  const problems = refusedAddresses(content);
  if (problems.length > 0) return refusal(400, problems);
  const next = answered(state, content, open.content);
  const saved = service(id, workspaceId, {
    open: { ...open, revision: revision + 1, content: next, missing: missingFrom(next), updatedAt: AT },
    published,
    status,
  });
  state.services = state.services.map((item) => (item.id === id ? saved : item));
  return Response.json(saved);
}

/** GET shared/services: published services in every workspace, by name. */
export function publishedServicesRoute({ services }: DraftState, url: URL): Response | undefined {
  if (url.pathname !== '/api/v1/shared/services') return undefined;
  const q = url.searchParams.get('q')?.toLowerCase() ?? '';
  const matching = services
    .filter(({ status, published }) => status === 'published' && published)
    .map(({ id, published }) => ({ id, name: published!.content.name, description: published!.content.description }))
    .filter(({ name }) => name.en.toLowerCase().includes(q))
    .toSorted((a, b) => a.name.en.localeCompare(b.name.en));
  const limit = Number(url.searchParams.get('limit') ?? 20);
  return Response.json({ items: matching.slice(0, limit), total: matching.length, limit, offset: 0 });
}
