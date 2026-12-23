import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ServiceGuide } from '../../api/service-guide';
import { App } from '../../app';
import { currentUserQueryKey } from '../../auth/use-current-user';
import { createAppRouter } from '../../router';
import {
  answerPublicServices,
  DEPENDS_GUIDE,
  FULL_GUIDE,
  MINIMAL_GUIDE,
  PUBLISHED_SERVICES,
} from '../../test-support/published-services';
import { stubServices } from '../../test-support/stub-services';

vi.mock('../devtools', () => ({ Devtools: () => null }));

const UNKNOWN_ID = '00000000-0000-4000-8000-999999999999';

function renderAt(path: string, user: unknown = null) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(currentUserQueryKey, user);
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<App queryClient={queryClient} router={router} />);
  return router;
}

async function renderGuide(guide: ServiceGuide) {
  stubServices((path) => answerPublicServices(path, PUBLISHED_SERVICES, [guide]));
  const router = renderAt(`/services/${guide.id}`);
  await screen.findByRole('heading', { level: 1, name: guide.name.en });
  return router;
}

const section = (name: string) => screen.getByRole('region', { name });
const itemsOf = (name: string) =>
  within(section(name))
    .getAllByRole('listitem')
    .map((item) => item.textContent);
/** What "At a glance" says for a label. */
const fact = (label: string) => {
  const term = within(section('Overview'))
    .getAllByRole('term')
    .find(({ textContent }) => textContent === label);
  if (!(term?.nextElementSibling instanceof HTMLElement)) throw new Error(`No ${label}`);
  return term.nextElementSibling;
};
const headings = () =>
  within(screen.getByRole('main'))
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);

describe('service guide', () => {
  it('Should show every section of a full guide in order (R27)', async () => {
    await renderGuide(FULL_GUIDE);
    const main = screen.getByRole('main');
    expect(within(main).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(headings()).toEqual([
      'Overview',
      'Eligibility',
      'Cost',
      'Documents needed',
      'Ways to access it',
      'What you receive',
      'Contact',
      'Where it’s available',
      'Legislation',
      'Life or business events',
      'Related services',
    ]);
    const nav = within(main).getByRole('navigation', { name: 'On this page' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(headings());
    for (const link of links) {
      const target = document.querySelector(link.getAttribute('href') ?? '');
      expect(target).toContainElement(screen.getByRole('heading', { level: 2, name: link.textContent }));
    }
  });

  it('Should name the organizations, linking those with a home page (R27)', async () => {
    await renderGuide(FULL_GUIDE);
    const provided = fact('Provided by');
    expect(provided).toHaveTextContent('Ministry of Water, Land and Resource Stewardship, FrontCounter BC');
    const links = within(provided).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['https://www2.gov.bc.ca/gov/content/water-land']);
  });

  it('Should show the description as paragraphs and lists (R14)', async () => {
    await renderGuide(FULL_GUIDE);
    expect(screen.getByText('Get a licence to fish in fresh water.').tagName).toBe('P');
    expect(screen.getByText('are 16 or older').tagName).toBe('LI');
  });

  it('Should show what each listed section holds (R10, R11, R27)', async () => {
    await renderGuide(FULL_GUIDE);
    expect(fact('Who it’s for')).toHaveTextContent('Everyone, Visitors');
    expect(fact('Cost')).toHaveTextContent('Varies');
    expect(fact('Processing time')).toHaveTextContent('2 weeks');
    expect(itemsOf('Eligibility')).toEqual(['AgeYou are 16 or older.', 'Residency']);
    expect(itemsOf('Cost')).toEqual([
      '$36.00Annual licence for residents of B.C.',
      '$1,250.50',
      'Some species need an extra stamp.',
    ]);
    expect(itemsOf('Documents needed')).toEqual([
      'Driver’s licence',
      'Fish and Wildlife IDThe number on your last licence.',
    ]);
    expect(itemsOf('What you receive')).toEqual(['Freshwater fishing licenceLicenceValid until March 31.']);
    expect(itemsOf('Where it’s available')).toEqual(['British Columbia']);
    expect(itemsOf('Life or business events')).toEqual(['Moving']);
  });

  it('Should lead with the online service, and link each way with a web address (R27, R28)', async () => {
    await renderGuide(FULL_GUIDE);
    const ways = within(section('Ways to access it'));
    expect(ways.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Online',
      'In person',
      'Phone',
    ]);
    expect(ways.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      'https://fishing.gov.bc.ca/buy',
      'https://fishing.gov.bc.ca/vendors',
    ]);
    const main = screen.getByRole('link', { name: 'Go to the online service (opens in a new tab)' });
    expect(main).toHaveAttribute('href', 'https://fishing.gov.bc.ca/buy');
    expect(main).toHaveClass('bcds-react-aria-Button', 'primary');
    expect(section('Ways to access it')).toHaveTextContent('Monday to Friday, 9 am to 4 pm');
  });

  it('Should link the contact details and legislation, without dialling an extension', async () => {
    await renderGuide(FULL_GUIDE);
    const hrefs = (name: string) =>
      within(section(name))
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(hrefs('Contact')).toEqual([
      ['1-877-855-3222 ext. 4', 'tel:18778553222'],
      ['fishing@example.gov.bc.ca', 'mailto:fishing@example.gov.bc.ca'],
      ['Go to the contact page', 'https://fishing.gov.bc.ca/contact'],
    ]);
    expect(section('Contact')).toHaveTextContent('Monday to Friday, 8:30 am to 4:30 pm');
    expect(within(section('Contact')).getByRole('heading', { level: 3, name: 'Help with licences' })).toBeVisible();
    expect(hrefs('Legislation')).toEqual([['Wildlife Act', 'https://www.bclaws.gov.bc.ca/wildlife-act']]);
    expect(itemsOf('Legislation')).toEqual(['Wildlife Act', 'Fisheries Act']);
  });

  it('Should open every link to another site in a new tab, as the portal’s others do (R28)', async () => {
    await renderGuide(FULL_GUIDE);
    const external = within(screen.getByRole('main'))
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('https:'));
    expect(external).toHaveLength(6);
    for (const link of external) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAccessibleName(`${link.textContent} (opens in a new tab)`);
    }
  });

  it('Should never link an address that is not https (R32)', async () => {
    const unsafe = 'javascript:alert(1)';
    await renderGuide({
      ...FULL_GUIDE,
      hasCompetentAuthority: FULL_GUIDE.hasCompetentAuthority.map((each) => ({ ...each, homepage: unsafe })),
      hasChannel: FULL_GUIDE.hasChannel.map((each) => ({ ...each, sdg: { accessURL: 'http://fishing.gov.bc.ca' } })),
      contactPoint: [
        { hasTelephone: null, hasEmail: null, contactPage: unsafe, openingHours: null, sdg: { purpose: null } },
      ],
      hasLegalResource: [{ name: { en: 'Wildlife Act' }, url: unsafe }],
      relatedService: [],
    });
    const hrefs = within(screen.getByRole('main'))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href') ?? '');
    expect(hrefs.filter((href) => href !== '/services' && !href.startsWith('#'))).toEqual([]);
    expect(itemsOf('Legislation')).toEqual(['Wildlife Act']);
  });

  it('Should open a related service’s guide within the portal (R27)', async () => {
    stubServices((path) =>
      answerPublicServices(path, PUBLISHED_SERVICES, [
        { ...FULL_GUIDE, relatedService: [{ id: MINIMAL_GUIDE.id, name: MINIMAL_GUIDE.name }] },
        MINIMAL_GUIDE,
      ]),
    );
    const router = renderAt(`/services/${FULL_GUIDE.id}`);
    const related = await screen.findByRole('region', { name: 'Related services' });
    const link = within(related).getByRole('link', { name: 'Address change' });
    expect(link).not.toHaveAttribute('target');
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Address change' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/services/${MINIMAL_GUIDE.id}`);
  });

  it('Should say in words that nothing is needed or charged, and leave out the optional sections (AE1, R9)', async () => {
    await renderGuide(MINIMAL_GUIDE);
    expect(headings()).toEqual(['Overview', 'Eligibility', 'Cost', 'Documents needed', 'Ways to access it']);
    expect(within(section('Eligibility')).getByText('There are no requirements.')).toBeInTheDocument();
    expect(within(section('Cost')).getByText('There is no cost.')).toBeInTheDocument();
    expect(within(section('Documents needed')).getByText('No documents are needed.')).toBeInTheDocument();
  });

  it('Should show "Depends on what you use it for." in all three sections (AE12, R9)', async () => {
    await renderGuide(DEPENDS_GUIDE);
    for (const name of ['Eligibility', 'Cost', 'Documents needed']) {
      expect(within(section(name)).getByText('Depends on what you use it for.')).toBeInTheDocument();
    }
  });

  it('Should leave out a section that was never answered rather than say "none" (R9)', async () => {
    await renderGuide({
      ...MINIMAL_GUIDE,
      sdg: { answers: { holdsRequirement: null, hasInputType: null, hasCost: null } },
    });
    expect(headings()).toEqual(['Overview', 'Ways to access it']);
    expect(section('Overview')).not.toHaveTextContent('Cost');
  });
});

describe('service guide states', () => {
  it('Should show the Not Found page after one request for a guide that isn’t published (AE9, R30)', async () => {
    const asked = stubServices();
    renderAt(`/services/${UNKNOWN_ID}`);
    expect(await screen.findByText('Error 404 - Page not found')).toBeInTheDocument();
    // Longer than React Query's first retry delay, a second.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(asked).toEqual([`/api/v1/shared/services/${UNKNOWN_ID}`]);
  });

  it.each(['foo.bar', 'a%20b', 'change-your-address', `${FULL_GUIDE.id}0`])(
    'Should show the Not Found page without a request for the malformed id %s (R30)',
    async (id) => {
      const asked = stubServices();
      renderAt(`/services/${id}`);
      expect(await screen.findByText('Error 404 - Page not found')).toBeInTheDocument();
      expect(asked).toEqual([]);
    },
  );

  it('Should show it is loading, then an error whose Try again loads the guide', async () => {
    let failing = true;
    stubServices((path) =>
      failing && path.startsWith('/api/v1/shared/services') ? { status: 503, json: { statusCode: 503 } } : undefined,
    );
    renderAt(`/services/${MINIMAL_GUIDE.id}`);
    expect(await screen.findByRole('status')).toHaveTextContent('Loading service…');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load this service');

    failing = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Address change' })).toBeInTheDocument();
  });

  it('Should still open Bookmarks at /services/bookmarks, not a guide', async () => {
    const asked = stubServices((path) =>
      path === '/api/auth/keep-alive' ? Response.json({ idleExpiresAt: Date.now() + 1_800_000 }) : undefined,
    );
    renderAt('/services/bookmarks', { id: 'p-1', name: 'Ada Lovelace', email: null });
    expect(await screen.findByRole('tab', { name: 'Bookmarks' })).toHaveAttribute('aria-selected', 'true');
    expect(asked).toEqual([]);
  });
});
