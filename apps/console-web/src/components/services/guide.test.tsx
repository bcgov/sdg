import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ServiceContent } from '../../api/service-content';
import { HOUSING } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, readyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

const coded = (id: string, en: string) => ({ id, prefLabel: { en } });
const text = (en: string) => ({ en });

/** Every R7 section, with every kind of row. */
const FULL: ServiceContent = {
  name: text('Rent help'),
  description: text('Help with rent.\n\n- Monthly\n- Yearly'),
  hasCompetentAuthority: [
    { ...coded('org-1', 'BC Housing'), homepage: null, retired: false },
    { ...coded('org-2', 'Old Ministry'), homepage: null, retired: true },
  ],
  addressee: [coded('students', 'Students'), coded('seniors', 'Seniors')],
  holdsRequirement: [{ type: coded('age', 'Age'), description: text('19 or older') }],
  hasCost: [
    { hasValue: 25, description: text('Application fee') },
    { hasValue: 0, description: text('Renewal') },
    { hasValue: null, description: text('Varies by city') },
  ],
  hasInputType: [
    { type: coded('passport', 'Passport'), description: null, sdg: { customName: null } },
    { type: null, description: text('Signed'), sdg: { customName: text('Landlord letter') } },
  ],
  hasChannel: [
    {
      type: coded('online', 'Online'),
      description: text('Apply any time'),
      openingHours: text('24 hours'),
      sdg: { accessURL: 'https://housing.example.ca/apply' },
    },
  ],
  processingTime: 'P10D',
  produces: [{ type: coded('grant', 'Grant'), name: text('Monthly payment'), description: null }],
  contactPoint: [
    {
      hasTelephone: '250-555-0100',
      hasEmail: 'rent@example.ca',
      contactPage: 'https://housing.example.ca/contact',
      openingHours: text('Weekdays'),
      sdg: { purpose: text('Rent help') },
    },
  ],
  spatial: [coded('kootenay', 'Kootenay')],
  hasLegalResource: [{ name: text('Housing Act'), url: 'https://laws.example.ca/housing' }],
  isGroupedBy: [coded('moving', 'Moving')],
  relatedService: [{ id: 'svc-2', name: text('Home repairs'), available: false }],
  sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
};

const AT = `${servicesPath}/svc-1`;

afterEach(() => {
  vi.restoreAllMocks();
});

const guide = () => screen.findByRole('tabpanel', { name: 'Guide' });
const sections = (panel: HTMLElement) =>
  within(panel)
    .getAllByRole('term')
    .map((term) => term.textContent);
function section(panel: HTMLElement, name: string): HTMLElement {
  const content = within(panel).getByText(name, { selector: 'dt' }).nextElementSibling;
  if (!(content instanceof HTMLElement)) throw new Error(`${name} has no content`);
  return content;
}

describe('the Guide tab (R7, R9, R14, R27)', () => {
  it('shows every section in the order residents read them', async () => {
    housingServices('viewer', [service('svc-1', HOUSING.id, { open: version('v', FULL) })]);
    renderAt(AT);
    const panel = await guide();
    expect(sections(panel)).toEqual([
      'Name',
      'Responsible organizations',
      'Description',
      'Who it’s for',
      'Eligibility',
      'Cost',
      'Documents needed',
      'Ways to access it',
      'Processing time',
      'What you receive',
      'Contact',
      'Where it’s available',
      'Legislation',
      'Life or business events',
      'Related services',
    ]);
    expect(section(panel, 'Responsible organizations')).toHaveTextContent('BC HousingOld MinistryRetired');
    expect(within(section(panel, 'Description')).getAllByRole('listitem')).toHaveLength(2);
    expect(section(panel, 'Eligibility')).toHaveTextContent('Age19 or older');
    expect(section(panel, 'Cost')).toHaveTextContent('$25.00Application feeFreeRenewalVaries by city');
    expect(section(panel, 'Documents needed')).toHaveTextContent('PassportLandlord letterSigned');
    expect(within(section(panel, 'Ways to access it')).getByRole('link')).toHaveAttribute(
      'href',
      'https://housing.example.ca/apply',
    );
    expect(section(panel, 'Processing time')).toHaveTextContent(/^10 days$/);
    expect(section(panel, 'Contact')).toHaveTextContent('Rent help250-555-0100');
    expect(within(section(panel, 'Legislation')).getByRole('link', { name: 'Housing Act' })).toBeInTheDocument();
    expect(section(panel, 'Related services')).toHaveTextContent('Home repairs (not published)');
    expect(within(panel).queryByText('Missing')).toBeNull();
  });

  it('shows the answers in words, and leaves out optional sections with nothing in them (R9)', async () => {
    const content = readyContent('Rent help', {
      sdg: { answers: { holdsRequirement: 'none', hasInputType: 'none', hasCost: 'depends' } },
    });
    housingServices('viewer', [service('svc-1', HOUSING.id, { open: version('v', content) })]);
    renderAt(AT);
    const panel = await guide();
    expect(section(panel, 'Eligibility')).toHaveTextContent('There are no requirements.');
    expect(section(panel, 'Documents needed')).toHaveTextContent('No documents are needed.');
    expect(section(panel, 'Cost')).toHaveTextContent('Depends on what you use it for.');
    expect(within(panel).queryByText('Processing time')).toBeNull();
  });

  it('says which required sections a draft is missing (R8)', async () => {
    housingServices('viewer', [service('svc-1', HOUSING.id, { open: version('v', emptyContent('Bikes')) })]);
    renderAt(AT);
    const panel = await guide();
    for (const name of [
      'Responsible organizations',
      'Description',
      'Who it’s for',
      'Eligibility',
      'Cost',
      'Documents needed',
      'Ways to access it',
    ])
      expect(section(panel, name)).toHaveTextContent('Missing. Needed before this can be published.');
  });

  it('offers the draft and the published version when there are both, the draft first (F2)', async () => {
    const user = userEvent.setup();
    const open = version('v-2', readyContent('Rent grants'));
    const published = version('v-1', FULL, { state: 'published' });
    housingServices('viewer', [service('svc-1', HOUSING.id, { open, published })]);
    const { router } = renderAt(AT);
    expect(section(await guide(), 'Name')).toHaveTextContent('Rent grants');
    await user.click(screen.getByRole('radio', { name: 'Published' }));
    expect(section(await guide(), 'Name')).toHaveTextContent('Rent help');
    expect(router.state.location.search).toEqual({ version: 'published' });
  });

  it('offers no choice of version when there is one', async () => {
    housingServices('viewer', [
      service('svc-1', HOUSING.id, { published: version('v', FULL, { state: 'published' }) }),
    ]);
    renderAt(AT);
    await guide();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
