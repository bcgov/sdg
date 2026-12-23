import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi, nestError } from '../../test-support/fake-console-api';
import { organization, retired } from '../../test-support/fake-organizations';
import { GRANTS, mine, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';

const ORGANIZATIONS = '/api/v1/console/organizations';
const HOUSING = organization('org-housing', 'Housing BC', {
  altLabel: [{ en: 'BC Housing' }],
  classification: { id: 'crown-corporation', prefLabel: { en: 'Crown corporation' } },
  spatial: { id: 'kootenay', prefLabel: { en: 'Kootenay' } },
});
const HEALTH = organization('org-health', 'Ministry of Health');
const OLD = retired(organization('org-old', 'Ministry of Old Things'));

afterEach(() => {
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

async function names() {
  const table = await screen.findByRole('grid', { name: 'Organizations' });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return within(table)
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);
}
const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('[role="row"]');

async function choose(user: User, select: RegExp, option: string, within_: HTMLElement = document.body) {
  await user.click(within(within_).getByRole('button', { name: select }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function openAdd(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Add organization' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add organization' });
  await within(dialog).findByRole('textbox', { name: /^Name/ });
  return dialog;
}
const submit = (user: User, dialog: HTMLElement) =>
  user.click(within(dialog).getByRole('button', { name: 'Add organization' }));

describe('Platform › Organizations (R4, R5)', () => {
  it('lists every organization by name with its type, region and whether it is retired, each row opening its detail', async () => {
    fakeConsoleApi({ organizations: [HEALTH, OLD, HOUSING] });
    renderAt('/organizations');
    expect(await screen.findByRole('heading', { level: 1, name: 'Organizations' })).toBeInTheDocument();
    expect(await names()).toEqual(['Housing BC', 'Ministry of Health', 'Ministry of Old Things']);
    expect(rowOf('Housing BC')).toHaveTextContent('Crown corporation');
    expect(rowOf('Housing BC')).toHaveTextContent('Kootenay');
    expect(rowOf('Housing BC')).not.toHaveTextContent('Retired');
    expect(rowOf('Ministry of Old Things')).toHaveTextContent('Retired');
    expect(rowOf('Housing BC')).toHaveAttribute('data-href', '/organizations/org-housing');
  });

  it('keeps the search and the status filter in the address', async () => {
    const user = userEvent.setup();
    fakeConsoleApi({ organizations: [HEALTH, OLD, HOUSING] });
    const { router } = renderAt('/organizations');
    await names();
    await choose(user, /Status/, 'Current');
    await waitFor(async () => expect(await names()).toEqual(['Housing BC', 'Ministry of Health']));
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'bc hous');
    await waitFor(async () => expect(await names()).toEqual(['Housing BC']));
    expect(router.state.location.search).toEqual({ q: 'bc hous', status: 'current' });
  });

  it('applies the search, status and type in the address when the page loads', async () => {
    const wood = retired(organization('org-wood', 'Ministry of Wood'));
    const oldCrown = retired({ ...HOUSING, id: 'org-crown', prefLabel: { en: 'Old Things Crown' } });
    fakeConsoleApi({ organizations: [HEALTH, OLD, HOUSING, wood, oldCrown] });
    const search = { q: 'old', status: 'retired', type: 'ministry' };
    const { router } = renderAt(`/organizations?${new URLSearchParams(search).toString()}`);
    expect(await names()).toEqual(['Ministry of Old Things']);
    await waitFor(() => expect(screen.getByRole('button', { name: /Type/ })).toHaveTextContent('Ministry'));
    expect(router.state.location.search).toEqual(search);
  });

  it('sends console staff to their workspace, whose menu has no Organizations', async () => {
    fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(GRANTS, 'admin')] },
      workspaces: [workspaceRead(GRANTS)],
    });
    const { router } = renderAt('/organizations');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${GRANTS.id}/overview`));
    expect(await screen.findByRole('link', { name: 'Members' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Organizations' })).toBeNull();
  });
});

describe('Add organization (R5, R32)', () => {
  it('adds one with every field, closes the dialog and lists it', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({ organizations: [HEALTH, OLD] });
    renderAt('/organizations');
    const dialog = await openAdd(user);
    const field = (name: RegExp) => within(dialog).getByRole('textbox', { name });
    // Pasted, because typing every key of a form this long takes CI most of the test's time limit.
    const fill = async (name: RegExp, text: string) => {
      await user.click(field(name));
      await user.paste(text);
    };
    await fill(/^Name/, ' BC Parks ');
    await user.type(field(/Other names/), 'Parks{Enter}{Enter}Provincial Parks');
    await choose(user, /Type/, 'Crown corporation', dialog);
    await choose(user, /Region/, 'Kootenay', dialog);
    await choose(user, /Part of/, 'Ministry of Health', dialog);
    await fill(/Description/, 'Looks after parks.');
    await fill(/Home page/, 'https://bcparks.ca');
    await fill(/Phone/, '250-555-0100');
    await fill(/Email/, 'parks@gov.bc.ca');
    await fill(/Contact page/, 'https://bcparks.ca/contact');
    await submit(user, dialog);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Added BC Parks.')).toBeInTheDocument();
    await waitFor(async () => expect(await names()).toContain('BC Parks'));
    expect(api.callsTo('POST', ORGANIZATIONS)[0]?.body).toEqual({
      prefLabel: { en: 'BC Parks' },
      altLabel: [{ en: 'Parks' }, { en: 'Provincial Parks' }],
      classification: 'crown-corporation',
      spatial: 'kootenay',
      subOrganizationOf: HEALTH.id,
      description: { en: 'Looks after parks.' },
      homepage: 'https://bcparks.ca',
      contactPoint: {
        telephone: '250-555-0100',
        email: 'parks@gov.bc.ca',
        contactPage: 'https://bcparks.ca/contact',
      },
    });
  });

  it('needs a name and a region before sending anything, and goes to the first field to correct', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi();
    renderAt('/organizations');
    const dialog = await openAdd(user);
    await submit(user, dialog);
    expect(await within(dialog).findByText('Enter a name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a region.')).toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: /^Name/ });
    expect(name).toHaveFocus();
    await user.type(name, 'BC Parks');
    expect(name).toHaveValue('BC Parks');
    await submit(user, dialog);
    expect(within(dialog).getByRole('button', { name: /Region/ })).toHaveFocus();
    expect(api.callsTo('POST', ORGANIZATIONS)).toEqual([]);
  });

  it('shows a taken name on the name field and keeps what was typed', async () => {
    const user = userEvent.setup();
    fakeConsoleApi({ organizations: [HEALTH] });
    renderAt('/organizations');
    const dialog = await openAdd(user);
    const name = within(dialog).getByRole('textbox', { name: /^Name/ });
    await user.type(name, 'ministry of health');
    await choose(user, /Region/, 'Kootenay', dialog);
    await submit(user, dialog);
    await waitFor(() => expect(name).toHaveAccessibleDescription(/An organization with this name already exists/));
    expect(name).toHaveValue('ministry of health');
  });

  it('shows each refused value beside its field, and anything else in the form', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi();
    renderAt('/organizations');
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'BC Parks');
    await choose(user, /Region/, 'Kootenay', dialog);
    const https = 'Enter a web address that starts with https://';
    api.refuseNext('POST', ORGANIZATIONS, () =>
      nestError(400, [
        `homepage: ${https}`,
        `contactPoint.email: Enter an email address`,
        'altLabel.1.en: Use 500 characters or fewer',
        'Something else is wrong',
      ]),
    );
    await submit(user, dialog);
    const field = (name: RegExp) => within(dialog).getByRole('textbox', { name });
    await waitFor(() => expect(field(/Home page/)).toHaveAccessibleDescription(expect.stringContaining(https)));
    expect(field(/Other names/)).toHaveFocus();
    expect(field(/Email/)).toHaveAccessibleDescription('Enter an email address');
    expect(field(/Other names/)).toHaveAccessibleDescription(/Use 500 characters or fewer/);
    expect(field(/Contact page/)).toHaveAccessibleDescription('Starts with https://');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Something else is wrong');
  });

  it('offers every current organization as the parent, past the first hundred, and no retired choice', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 122 }, (_, index) =>
      organization(`org-${index}`, `Body ${String(index).padStart(3, '0')}`),
    );
    fakeConsoleApi({ organizations: [...many, OLD] });
    renderAt('/organizations');
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: /Part of/ }));
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toEqual(['None', ...many.map(({ prefLabel }) => prefLabel.en)]);
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: /Region/ }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'British Columbia',
      'Kootenay',
    ]);
  });

  it('says so when the choices cannot be loaded, and tries again', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi();
    api.refuseNext('GET', '/api/v1/console/code-lists', () => nestError(503, 'down'));
    renderAt('/organizations');
    await names();
    api.refuseNext('GET', '/api/v1/console/code-lists', () => nestError(503, 'down'));
    await user.click(screen.getByRole('button', { name: 'Add organization' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add organization' });
    await user.click(await within(dialog).findByRole('button', { name: 'Try again' }));
    expect(await within(dialog).findByRole('textbox', { name: /^Name/ })).toBeInTheDocument();
  });
});
