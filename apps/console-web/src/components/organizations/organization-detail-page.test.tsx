import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi, nestError } from '../../test-support/fake-console-api';
import { organization, retired } from '../../test-support/fake-organizations';
import { renderAt } from '../../test-support/render';

const HEALTH = organization('org-health', 'Ministry of Health');
const HOUSING = organization('org-housing', 'Housing BC', {
  altLabel: [{ en: 'BC Housing' }, { en: 'BCH' }],
  subOrganizationOf: { id: HEALTH.id, prefLabel: HEALTH.prefLabel },
  description: { en: 'Homes for people.\n\n- Rent help\n- Repairs' },
  homepage: 'https://housing.example.ca',
  contactPoint: { telephone: '250-555-0100', email: 'help@housing.example.ca', contactPage: null },
});
const PATH = `/api/v1/console/organizations/${HOUSING.id}`;
const AT = '/organizations/org-housing';

afterEach(() => {
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

/** What the details say for `term`. */
const fact = (term: string) => screen.getByText(term, { selector: 'dt' }).nextElementSibling;

async function openEdit(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Edit details' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit details' });
  await within(dialog).findByRole('textbox', { name: /^Name/ });
  return dialog;
}

describe('an organization’s page (R4, R5)', () => {
  it('shows its details, with a link to the organization it is part of', async () => {
    fakeConsoleApi({ organizations: [HOUSING, HEALTH] });
    renderAt(AT);
    expect(await screen.findByRole('region', { name: 'Housing BC' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Housing BC' })).toBeInTheDocument();
    expect(fact('Other names')).toHaveTextContent('BC HousingBCH');
    expect(fact('Type')).toHaveTextContent('Ministry');
    expect(fact('Region')).toHaveTextContent('British Columbia');
    expect(screen.getByRole('link', { name: 'Ministry of Health' })).toHaveAttribute(
      'href',
      '/organizations/org-health',
    );
    expect(within(screen.getByText('Homes for people.').parentElement!).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'https://housing.example.ca' })).toBeInTheDocument();
    expect(fact('Phone')).toHaveTextContent('250-555-0100');
    expect(fact('Contact page')).toHaveTextContent('—');
  });

  it('says when there is no such organization', async () => {
    fakeConsoleApi();
    renderAt(AT);
    expect(await screen.findByText('There is no such organization.')).toBeInTheDocument();
  });

  it('sends only what an edit changed, so a retired parent it already has is not chosen again', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({ organizations: [HOUSING, retired(HEALTH)] });
    renderAt(AT);
    const dialog = await openEdit(user);
    expect(within(dialog).getByRole('button', { name: /Part of/ })).toHaveTextContent('Ministry of Health');
    const name = within(dialog).getByRole('textbox', { name: /^Name/ });
    await user.clear(name);
    await user.type(name, 'BC Housing Agency');
    await user.clear(within(dialog).getByRole('textbox', { name: /Phone/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('heading', { level: 1, name: 'BC Housing Agency' })).toBeInTheDocument();
    expect(screen.getByText('Saved BC Housing Agency.')).toBeInTheDocument();
    expect(api.callsTo('PATCH', PATH).map((call) => call.body)).toEqual([
      {
        prefLabel: { en: 'BC Housing Agency' },
        contactPoint: { telephone: null, email: 'help@housing.example.ca', contactPage: null },
      },
    ]);
  });

  it('closes a form saved unchanged without sending an empty edit, which core-api refuses', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({ organizations: [HOUSING, HEALTH] });
    renderAt(AT);
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.callsTo('PATCH', PATH)).toEqual([]);
  });

  it('shows a refused parent on Part of, and never offers the organization itself', async () => {
    const user = userEvent.setup();
    const below = organization('org-below', 'Below Housing');
    const api = fakeConsoleApi({ organizations: [HOUSING, HEALTH, below] });
    const message = 'An organization can’t be part of itself or of one below it';
    const refusal = { statusCode: 400, message, reason: 'parent-cycle', fields: { subOrganizationOf: message } };
    api.refuseNext('PATCH', PATH, () => Response.json(refusal, { status: 400 }));
    renderAt(AT);
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: /Part of/ }));
    expect(screen.queryByRole('option', { name: 'Housing BC' })).toBeNull();
    await user.click(await screen.findByRole('option', { name: 'Below Housing' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: /Part of/ })).toHaveAccessibleDescription(message),
    );
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('retires after a confirmation that published guides keep naming it, and restores it', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({ organizations: [HOUSING, HEALTH] });
    renderAt(AT);
    await user.click(await screen.findByRole('button', { name: 'Retire' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Retire Housing BC?' });
    expect(dialog).toHaveTextContent('Published guides that name it keep naming it');
    expect(dialog).toHaveTextContent('can’t be chosen for services any more');
    expect(api.callsTo('POST', `${PATH}/retire`)).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Retire' }));

    expect(await screen.findByText('Retired Housing BC.')).toBeInTheDocument();
    expect(await screen.findByText('Retired')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Restored Housing BC.')).toBeInTheDocument();
    expect(screen.queryByText('Retired')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retire' })).toBeInTheDocument();
  });

  it('says so when retiring fails, and a retry sends it again', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({ organizations: [HOUSING] });
    api.refuseNext('POST', `${PATH}/retire`, () => nestError(503, 'down'));
    renderAt(AT);
    await user.click(await screen.findByRole('button', { name: 'Retire' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Retire' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nothing was changed for Housing BC');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Retired Housing BC.')).toBeInTheDocument();
  });
});
