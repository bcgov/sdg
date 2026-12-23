import type { ServiceContent } from '../api/service-content';
import type {
  ConsoleService,
  OpenState,
  ServicePerson,
  ServiceRow,
  ServiceState,
  ServiceVersion,
} from '../api/services';

const AT = '2026-12-01T17:00:00.000Z';
export const WREN: ServicePerson = { id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f', name: 'Wren Writer' };

const online = { id: 'online', prefLabel: { en: 'Online' } };

/** A guide with only its name, as Create service leaves it. */
export function emptyContent(name: string): ServiceContent {
  return {
    name: { en: name },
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
}

/** A guide with everything R7 needs to publish. */
export function readyContent(name: string, overrides: Partial<ServiceContent> = {}): ServiceContent {
  return {
    ...emptyContent(name),
    description: { en: 'Help with rent.\n\n- Monthly\n- Yearly' },
    hasCompetentAuthority: [
      { id: 'org-housing', prefLabel: { en: 'BC Housing' }, homepage: 'https://housing.example.ca', retired: false },
    ],
    addressee: [{ id: 'everyone', prefLabel: { en: 'Everyone' } }],
    hasChannel: [
      { type: online, description: null, openingHours: null, sdg: { accessURL: 'https://housing.example.ca/apply' } },
    ],
    sdg: { answers: { holdsRequirement: 'none', hasInputType: 'depends', hasCost: 'none' } },
    ...overrides,
  };
}

/** The R7 properties `content` still needs, as core-api lists them. */
export function missingFrom(content: ServiceContent): string[] {
  const { answers } = content.sdg;
  const unanswered = (section: keyof typeof answers) =>
    answers[section] === null || (answers[section] === 'listed' && content[section].length === 0);
  const needed: readonly (readonly [string, boolean])[] = [
    ['description', content.description === null],
    ['hasCompetentAuthority', content.hasCompetentAuthority.length === 0],
    ['addressee', content.addressee.length === 0],
    ['hasChannel', content.hasChannel.length === 0],
    ['holdsRequirement', unanswered('holdsRequirement')],
    ['hasInputType', unanswered('hasInputType')],
    ['hasCost', unanswered('hasCost')],
  ];
  return needed.filter(([, isMissing]) => isMissing).map(([property]) => property);
}

export function version(id: string, content: ServiceContent, overrides: Partial<ServiceVersion> = {}): ServiceVersion {
  return {
    id,
    revision: 1,
    state: 'draft',
    returnComment: null,
    createdBy: WREN,
    editedBy: WREN,
    createdAt: AT,
    updatedAt: AT,
    publishedAt: overrides.state === 'published' || overrides.state === 'superseded' ? AT : null,
    missing: missingFrom(content),
    content,
    ...overrides,
  };
}

export function openStateOf({ open }: Pick<ConsoleService, 'open'>): OpenState | null {
  if (!open) return null;
  if (open.state === 'in_review') return 'in_review';
  return open.returnComment === null ? 'draft' : 'returned';
}

const stateOf = (held: Pick<ConsoleService, 'open' | 'status'>): ServiceState =>
  held.status === 'published' ? 'published' : (openStateOf(held) ?? 'unpublished');

interface ServiceParts {
  readonly open?: ServiceVersion | null;
  readonly published?: ServiceVersion | null;
  /** By default live once it has a published version. */
  readonly status?: ConsoleService['status'];
}

/** A service holding these versions, with the state core-api would work out from them. */
export function service(
  id: string,
  workspaceId: string,
  { open = null, published = null, status = published ? 'published' : 'unpublished' }: ServiceParts,
): ConsoleService {
  return { id, workspaceId, status, state: stateOf({ open, status }), deletable: published === null, open, published };
}

/** Its row in the workspace's list: the draft's name, date and writer when it has one. */
export function rowOf(found: ConsoleService): ServiceRow {
  const shown = (found.open ?? found.published)!;
  return {
    id: found.id,
    name: shown.content.name,
    state: found.state,
    openState: openStateOf(found),
    updatedAt: shown.updatedAt,
    editedBy: shown.editedBy,
  };
}
