import type { ServiceGuide } from '../api/service-guide';
import type { ServiceList, ServiceSummary } from '../api/services';

/** Made-up services in A–Z order, as core-api sorts them: three pages of twelve, twelve and five. */
const NAMES = [
  'Address change',
  'Birth certificate',
  'Boating licence',
  'Business registration',
  'Camping reservation',
  'Child care benefit',
  'Court date lookup',
  'Dental plan',
  'Driver’s licence renewal',
  'Emergency support',
  'Farm vehicle permit',
  'Fishing licence',
  'Garden waste pickup',
  'Health records',
  'Home owner grant',
  'Hunting licence',
  'Income assistance',
  'Job training',
  'Land title search',
  'Marriage certificate',
  'Medical plan enrolment',
  'Music teacher registry',
  'Name change',
  'Organ donor registration',
  'Property tax deferral',
  'Rental dispute',
  'Student loan',
  'Water licence',
  'Wildfire notices',
];

const idOf = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;

export const PUBLISHED_SERVICES: readonly ServiceSummary[] = NAMES.map((name, index) => ({
  id: idOf(index),
  name: { en: name },
  description: { en: `What to know about ${name.toLowerCase()}, and where to go for it.` },
  // Every third service has no web address of its own.
  sdg: { accessURL: index % 3 === 2 ? null : `https://service-${index + 1}.example/` },
}));

const summary = (index: number): ServiceSummary => PUBLISHED_SERVICES[index]!;

const coded = (id: string, en: string) => ({ id, prefLabel: { en } });

/** Every section filled in. */
export const FULL_GUIDE: ServiceGuide = {
  id: summary(11).id,
  name: summary(11).name,
  description: {
    en: 'Get a licence to fish in fresh water.\n\nYou need a licence if you:\n\n- fish in lakes, rivers or streams\n- are 16 or older',
  },
  hasCompetentAuthority: [
    {
      id: '10000000-0000-4000-8000-000000000001',
      prefLabel: { en: 'Ministry of Water, Land and Resource Stewardship' },
      homepage: 'https://www2.gov.bc.ca/gov/content/water-land',
    },
    { id: '10000000-0000-4000-8000-000000000002', prefLabel: { en: 'FrontCounter BC' }, homepage: null },
  ],
  addressee: [coded('everyone', 'Everyone'), coded('visitors', 'Visitors')],
  spatial: [coded('british-columbia', 'British Columbia')],
  isGroupedBy: [coded('moving', 'Moving')],
  hasChannel: [
    {
      type: coded('online', 'Online'),
      description: { en: 'Buy a licence and print it at home.' },
      openingHours: null,
      sdg: { accessURL: 'https://fishing.gov.bc.ca/buy' },
    },
    {
      type: coded('in-person', 'In person'),
      description: { en: 'Buy a licence from a vendor near you.' },
      openingHours: { en: 'Monday to Friday, 9 am to 4 pm' },
      sdg: { accessURL: 'https://fishing.gov.bc.ca/vendors' },
    },
    {
      type: coded('phone', 'Phone'),
      description: { en: 'Call us to buy a licence.' },
      openingHours: null,
      sdg: { accessURL: null },
    },
  ],
  holdsRequirement: [
    { type: coded('age', 'Age'), description: { en: 'You are 16 or older.' } },
    { type: coded('residency', 'Residency'), description: null },
  ],
  hasInputType: [
    { type: coded('drivers-licence', 'Driver’s licence'), description: null, sdg: { customName: null } },
    {
      type: null,
      description: { en: 'The number on your last licence.' },
      sdg: { customName: { en: 'Fish and Wildlife ID' } },
    },
  ],
  hasCost: [
    { hasValue: 36, currency: 'CAD', description: { en: 'Annual licence for residents of B.C.' } },
    { hasValue: 1250.5, currency: 'CAD', description: null },
    { hasValue: null, currency: 'CAD', description: { en: 'Some species need an extra stamp.' } },
  ],
  processingTime: 'P14D',
  produces: [
    {
      type: coded('licence', 'Licence'),
      name: { en: 'Freshwater fishing licence' },
      description: { en: 'Valid until March 31.' },
    },
  ],
  contactPoint: [
    {
      hasTelephone: '1-877-855-3222 ext. 4',
      hasEmail: 'fishing@example.gov.bc.ca',
      contactPage: 'https://fishing.gov.bc.ca/contact',
      openingHours: { en: 'Monday to Friday, 8:30 am to 4:30 pm' },
      sdg: { purpose: { en: 'Help with licences' } },
    },
  ],
  hasLegalResource: [
    { name: { en: 'Wildlife Act' }, url: 'https://www.bclaws.gov.bc.ca/wildlife-act' },
    { name: { en: 'Fisheries Act' }, url: null },
  ],
  relatedService: [
    { id: summary(2).id, name: summary(2).name },
    { id: summary(15).id, name: summary(15).name },
  ],
  sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
};

/** Only what publishing requires, with none of eligibility, documents and cost. */
export const MINIMAL_GUIDE: ServiceGuide = {
  id: summary(0).id,
  name: summary(0).name,
  description: { en: 'Tell us your new address.' },
  hasCompetentAuthority: [
    { id: '10000000-0000-4000-8000-000000000003', prefLabel: { en: 'Service BC' }, homepage: null },
  ],
  addressee: [coded('everyone', 'Everyone')],
  spatial: [],
  isGroupedBy: [],
  hasChannel: [
    {
      type: coded('online', 'Online'),
      description: null,
      openingHours: null,
      sdg: { accessURL: 'https://address.gov.bc.ca/' },
    },
  ],
  holdsRequirement: [],
  hasInputType: [],
  hasCost: [],
  processingTime: null,
  produces: [],
  contactPoint: [],
  hasLegalResource: [],
  relatedService: [],
  sdg: { answers: { holdsRequirement: 'none', hasInputType: 'none', hasCost: 'none' } },
};

/** An entry that leads to many services (AE12). */
export const DEPENDS_GUIDE: ServiceGuide = {
  ...MINIMAL_GUIDE,
  id: summary(3).id,
  name: summary(3).name,
  sdg: { answers: { holdsRequirement: 'depends', hasInputType: 'depends', hasCost: 'depends' } },
};

export const SERVICES_PATH = '/api/v1/shared/services';

export interface PublicAnswer {
  readonly status: number;
  readonly json: unknown;
}

function listAnswer(params: URLSearchParams, services: readonly ServiceSummary[]): ServiceList {
  const limit = Number(params.get('limit') ?? 20);
  const q = params.get('q')?.trim().toLowerCase() ?? '';
  const found = services.filter((service) =>
    [service.name, service.description].some((text) => text?.en.toLowerCase().includes(q)),
  );
  const lastOffset = Math.max(0, Math.ceil(found.length / limit) - 1) * limit;
  const offset = Math.min(Number(params.get('offset') ?? 0), lastOffset);
  return { items: found.slice(offset, offset + limit), total: found.length, limit, offset };
}

/** How the public services API answers `path`; undefined for any other path. */
export function answerPublicServices(
  path: string,
  services: readonly ServiceSummary[] = PUBLISHED_SERVICES,
  guides: readonly ServiceGuide[] = [FULL_GUIDE, MINIMAL_GUIDE, DEPENDS_GUIDE],
): PublicAnswer | undefined {
  const url = new URL(path, 'http://portal.test');
  if (url.pathname === SERVICES_PATH) return { status: 200, json: listAnswer(url.searchParams, services) };
  if (!url.pathname.startsWith(`${SERVICES_PATH}/`)) return undefined;
  const guide = guides.find(({ id }) => url.pathname === `${SERVICES_PATH}/${id}`);
  return guide ? { status: 200, json: guide } : { status: 404, json: { statusCode: 404, message: 'Not Found' } };
}
