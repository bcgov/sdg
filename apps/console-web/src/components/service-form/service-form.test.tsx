import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { HOUSING } from '../../test-support/fake-workspaces';
import { emptyContent, readyContent, service, version } from '../../test-support/service-fixtures';
import { ID, AT, openForm, section, inSection, save, savedNote, withLaws, live } from '../../test-support/service-form';

describe('the form for a service (R7, R9, R12)', () => {
  it('Should show every section in order under the service’s name, the required ones marked', async () => {
    await openForm();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Edit Rent grants');
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => [heading.textContent, heading.nextElementSibling?.textContent])).toEqual([
      ['Name', 'Needed to publish'],
      ['Description', 'Needed to publish'],
      ['Responsible organizations', 'Needed to publish'],
      ['Who it’s for', 'Needed to publish'],
      ['Ways to access it', 'Needed to publish'],
      ['Eligibility', 'Needed to publish'],
      ['Documents needed', 'Needed to publish'],
      ['Cost', 'Needed to publish'],
      ['Processing time', undefined],
      ['What you receive', undefined],
      ['Contact', undefined],
      ['Where it’s available', undefined],
      ['Legislation', undefined],
      ['Life or business events', undefined],
      ['Related services', undefined],
    ]);
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getAllByRole('listitem');
    expect(crumbs.map((crumb) => crumb.textContent)).toEqual([
      'Housing Supports/',
      'Services/',
      'Rent grants/',
      'Edit',
    ]);
    expect(within(crumbs[2]!).getByRole('link')).toHaveAttribute('href', AT);
  });

  it('Should open at the section the address names, with focus on it (R8)', async () => {
    await openForm(emptyContent('Rent grants'), { hash: '#hasCost' });
    expect(section('Cost')).toHaveFocus();
  });

  it('Should move to a section from the section list', async () => {
    const { user, router } = await openForm();
    await user.click(
      within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name: 'Eligibility' }),
    );
    expect(section('Eligibility')).toHaveFocus();
    expect(router.state.location.pathname).toBe(`${AT}/edit`);
  });

  it('Should hide the cost rows once there is no cost, and save none (R9)', async () => {
    const cost = { hasValue: 30, description: null };
    const { user, saves } = await openForm({
      ...readyContent('Rent grants'),
      hasCost: [cost],
      sdg: { answers: { holdsRequirement: null, hasInputType: null, hasCost: 'listed' } },
    });
    expect(inSection('Cost').getByRole('textbox', { name: 'Amount in Canadian dollars' })).toHaveValue('30');
    await user.click(inSection('Cost').getByRole('radio', { name: 'There is no cost' }));
    expect(inSection('Cost').queryByRole('textbox')).toBeNull();
    await save(user);
    await savedNote();
    expect(saves()[0]).toMatchObject({
      content: {
        hasCost: [],
        sdg: { answers: { holdsRequirement: null, hasInputType: null, hasCost: 'none' } },
      },
    });
  });

  it('Should take a document from the list or one with a name of its own (R11)', async () => {
    const { user, saves } = await openForm();
    const documents = inSection('Documents needed');
    await user.click(documents.getByRole('radio', { name: 'Documents are needed' }));
    await user.click(documents.getByRole('button', { name: 'Add a document' }));
    const first = documents.getByRole('group', { name: 'Document 1' });
    await user.click(within(first).getByRole('button', { name: /Document$/ }));
    await user.click(await screen.findByRole('option', { name: 'Passport' }));
    expect(within(first).queryByRole('textbox', { name: 'Name of the document' })).toBeNull();
    await user.click(documents.getByRole('button', { name: 'Add a document' }));
    const second = documents.getByRole('group', { name: 'Document 2' });
    await user.click(within(second).getByRole('button', { name: /Document$/ }));
    await user.click(await screen.findByRole('option', { name: /Another document/ }));
    await user.type(within(second).getByRole('textbox', { name: 'Name of the document' }), 'Site plan');
    await save(user);
    await savedNote();
    expect(saves()[0]).toMatchObject({
      content: {
        hasInputType: [
          { type: 'passport', sdg: { customName: null } },
          { type: null, sdg: { customName: { en: 'Site plan' } } },
        ],
      },
    });
  });

  it('Should ask what each contact is for once there are several', async () => {
    const { user, saves } = await openForm();
    const contacts = inSection('Contact');
    const add = () => user.click(contacts.getByRole('button', { name: 'Add a contact' }));
    const field = (row: number, name: string) =>
      within(contacts.getByRole('group', { name: `Contact ${row}` })).getByRole('textbox', { name });
    await add();
    expect(field(1, 'What it’s for (optional)')).toBeInTheDocument();
    await user.type(field(1, 'Phone'), '250-555-0100');
    await add();
    await user.type(field(1, 'What it’s for'), 'Claims');
    await user.type(field(2, 'Phone'), '250-555-0199');
    await save(user);
    expect(field(2, 'What it’s for')).toHaveAccessibleDescription(/Enter what this contact is for\./);
    expect(saves()).toHaveLength(0);
    await user.type(field(2, 'What it’s for'), 'Billing');
    await save(user);
    await savedNote();
    expect(saves()[0]).toMatchObject({
      content: { contactPoint: [{ sdg: { purpose: { en: 'Claims' } } }, { sdg: { purpose: { en: 'Billing' } } }] },
    });
  });

  it('Should group organizations by type, and keep a retired one the draft names, marked (R5, AE8)', async () => {
    const retired = { id: 'org-old', prefLabel: { en: 'Ministry of Before' }, homepage: null, retired: true };
    const { user, saves } = await openForm({ ...emptyContent('Rent grants'), hasCompetentAuthority: [retired] });
    const organizations = inSection('Responsible organizations');
    expect(organizations.getByRole('row', { name: 'Ministry of Before (retired)' })).toBeInTheDocument();
    await user.click(organizations.getAllByRole('button')[0]!);
    const groups = await screen.findAllByRole('group');
    const listed = groups
      .filter((group) => within(group).queryAllByRole('option').length > 0)
      .map((group) => [
        document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
        within(group)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ]);
    expect(listed).toEqual([
      ['Ministry', ['Ministry of Health']],
      ['Crown corporation', ['BC Housing']],
      ['Retired', ['Ministry of Before (retired)']],
    ]);
    await user.click(screen.getByRole('option', { name: 'BC Housing' }));
    await user.keyboard('{Escape}');
    await save(user);
    await savedNote();
    expect(saves()[0]).toMatchObject({ content: { hasCompetentAuthority: ['org-old', 'org-housing'] } });
  });
});

describe('rows (R7)', () => {
  it('Should move into a new row, and after a removal to the next row or Add, saying what changed', async () => {
    const { user } = await openForm(withLaws('First Act', 'Second Act'));
    const laws = inSection('Legislation');
    const said = screen.getByRole('status', { name: 'Form updates' });
    await user.click(laws.getByRole('button', { name: 'Remove Law 1' }));
    expect(laws.getByRole('group', { name: 'Law 1' })).toHaveFocus();
    expect(laws.getByRole('textbox', { name: 'Name' })).toHaveValue('Second Act');
    expect(said).toHaveTextContent('Law 1 removed. 1 left.');
    await user.click(laws.getByRole('button', { name: 'Remove Law 1' }));
    expect(laws.getByRole('button', { name: 'Add a law' })).toHaveFocus();
    expect(said).toHaveTextContent('Law 1 removed. 0 left.');
    await user.click(laws.getByRole('button', { name: 'Add a law' }));
    expect(laws.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    expect(said).toHaveTextContent('Law 1 added.');
  });

  it('Should offer no more than 15 rows', async () => {
    const { user } = await openForm(withLaws(...Array.from({ length: 14 }, (_, index) => `Act ${index + 1}`)));
    const laws = inSection('Legislation');
    await user.click(laws.getByRole('button', { name: 'Add a law' }));
    expect(laws.getAllByRole('group')).toHaveLength(15);
    expect(laws.queryByRole('button', { name: 'Add a law' })).toBeNull();
    expect(laws.getByText('That is the most there can be (15).')).toBeInTheDocument();
  });
});

describe('related services', () => {
  it('Should find published services in any workspace, leaving out this one and those already added', async () => {
    const own = service(ID, HOUSING.id, {
      open: version('v-2', emptyContent('Rent grants'), { revision: 4 }),
      published: version('v-1', readyContent('Rent grants'), { state: 'published' }),
    });
    const { user, api, saves } = await openForm(undefined, {
      others: [live('svc-loan', 'Rent loans'), live('svc-bank', 'Rent bank')],
    });
    api.services = [own, ...api.services.slice(1)];
    const related = inSection('Related services');
    const search = related.getByRole('searchbox');
    await user.type(search, 'rent{Enter}');
    expect((await related.findAllByRole('button', { name: /^Add / })).map((found) => found.textContent)).toEqual([
      'Rent bankAdd',
      'Rent loansAdd',
    ]);
    expect(screen.queryByText(/^Saved at/)).toBeNull();
    await user.click(related.getByRole('button', { name: 'Add Rent loans' }));
    expect(search).toHaveFocus();
    await user.type(search, 'rent');
    expect(await related.findByRole('button', { name: 'Add Rent bank' })).toBeInTheDocument();
    expect(related.queryByRole('button', { name: 'Add Rent loans' })).toBeNull();
    await save(user);
    await savedNote();
    expect(saves()[0]).toMatchObject({ content: { relatedService: ['svc-loan'] } });
  });

  it('Should say what to do when the firewall blocks a search', async () => {
    const { user, api } = await openForm();
    api.refuseNext('GET', '/api/v1/shared/services', () => new Response('<html>Forbidden</html>', { status: 403 }));
    await user.type(inSection('Related services').getByRole('searchbox'), "driver's");
    expect(await screen.findByRole('alert')).toHaveTextContent(/The search was blocked.*apostrophe/);
  });
});
