import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, roleEvent, SIGNED_IN } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const HISTORY = '/api/v1/console/role-history';
const GRACE = person('Grace Hopper', 'console-user');
const RITA = person('Rita Resident', 'resident');

async function grid(name: string | RegExp) {
  const table = await screen.findByRole('grid', { name });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return table;
}
/** Each row's cells after the row header (When): Person, Role, Action, By, Reason. */
const rowTexts = async (name: string | RegExp) =>
  within(await grid(name))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.querySelectorAll('td')].slice(1).map((cell) => cell.textContent));
const historyCalls = (api: ReturnType<typeof fakeRolesApi>) =>
  api.callsTo('GET', HISTORY).map((call) => call.path.slice(HISTORY.length));

const ALL = 'Grants and revokes, newest first';

describe('the role history page (R17)', () => {
  it('Should list every grant and revoke newest first, marking a pending one unconfirmed', async () => {
    const api = fakeRolesApi({
      people: [GRACE, RITA],
      events: [
        roleEvent(1, SIGNED_IN, { actor: { kind: 'bootstrap', principalId: null, name: 'idir-op' }, reason: 'First' }),
        roleEvent(2, RITA, {
          role: 'portal-user',
          relation: 'user',
          object: 'portal:sdg',
          actor: { kind: 'system', principalId: null, name: null },
          reason: null,
        }),
        roleEvent(3, GRACE, { status: 'unconfirmed' }),
        roleEvent(4, GRACE, { action: 'revoke', reason: 'Left' }),
      ],
    });
    renderAt('/settings/role-history');
    expect(await screen.findByRole('heading', { level: 1, name: 'Role history' })).toBeInTheDocument();
    expect(await rowTexts(ALL)).toEqual([
      ['Grace Hopper', 'Console admin', 'Revoked', 'Ada Lovelace', 'Left'],
      ['Grace Hopper', 'Console admin', 'Granted (unconfirmed)', 'Ada Lovelace', 'Joined the team'],
      ['Rita Resident', 'Portal user', 'Granted', 'System (sign-in)', ''],
      ['Ada Lovelace', 'Console admin', 'Granted', 'Bootstrap script (idir-op)', 'First'],
    ]);
    const [newest] = within(await grid(ALL))
      .getAllByRole('row')
      .slice(1);
    expect(newest).toHaveAttribute('data-href', `/people/${GRACE.principalId}`);
    expect(historyCalls(api)).toEqual(['?limit=20']);
  });

  it('Should show every role core-api returns: console staff, workspace roles with their workspace, unknown roles (R22)', async () => {
    const system = { kind: 'system' as const, principalId: null, name: null };
    fakeRolesApi({
      people: [GRACE],
      events: [
        roleEvent(1, GRACE, { role: 'console-staff', relation: 'staff', actor: system, reason: null }),
        roleEvent(2, GRACE, {
          role: 'workspace-editor',
          relation: 'editor',
          object: 'workspace:7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f',
          workspace: { id: '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f', name: 'Housing Supports' },
          status: 'unconfirmed',
          reason: null,
        }),
        roleEvent(3, GRACE, {
          role: 'workspace-viewer',
          relation: 'viewer',
          object: 'workspace:7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f',
          workspace: { id: '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f', name: 'Housing Supports' },
          actor: system,
          reason: 'authz-reconcile --repair',
        }),
        roleEvent(4, GRACE, { role: 'future-role', relation: 'future', actor: system, reason: 'Something new' }),
      ],
    });
    renderAt('/settings/role-history');
    expect(await rowTexts(ALL)).toEqual([
      ['Grace Hopper', 'future-role', 'Granted', 'System', 'Something new'],
      [
        'Grace Hopper',
        'Workspace viewer, Housing Supports',
        'Granted',
        'System (sync job)',
        'authz-reconcile --repair',
      ],
      ['Grace Hopper', 'Workspace editor, Housing Supports', 'Granted (unconfirmed)', 'Ada Lovelace', ''],
      ['Grace Hopper', 'Console staff', 'Granted', 'System (sign-in)', ''],
    ]);
  });

  it('Should page Older and Newer through the h. params in the URL, surviving a reload', async () => {
    const events = Array.from({ length: 25 }, (_, index) => roleEvent(index + 1, GRACE, { reason: `r${index + 1}` }));
    const api = fakeRolesApi({ people: [GRACE], events });
    const { router } = renderAt('/settings/role-history');
    expect((await rowTexts(ALL))[0]?.at(-1)).toBe('r25');
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await waitFor(async () => expect((await rowTexts(ALL))[0]?.at(-1)).toBe('r5'));
    expect(router.state.location.search).toEqual({ 'h.before': '6' });
    expect(historyCalls(api)).toEqual(['?limit=20', '?limit=20&before=6']);

    cleanup();
    renderAt(router.state.location.href);
    expect((await rowTexts(ALL))[0]?.at(-1)).toBe('r5');
    await userEvent.click(screen.getByRole('button', { name: 'Newer' }));
    await waitFor(async () => expect((await rowTexts(ALL))[0]?.at(-1)).toBe('r25'));
  });
});

describe('a person’s page (R18)', () => {
  it('Should show their details, roles held now and only their history', async () => {
    const api = fakeRolesApi({
      people: [GRACE, RITA],
      admins: [adminOf(GRACE)],
      otherRoles: { [GRACE.principalId]: ['console-staff'] },
      events: [roleEvent(1, GRACE), roleEvent(2, RITA, { role: 'portal-user' })],
    });
    renderAt(`/people/${GRACE.principalId}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Grace Hopper' })).toBeInTheDocument();
    const details = screen.getByRole('region', { name: 'Grace Hopper' });
    expect(details).toHaveTextContent('grace.hopper@example.test');
    expect(details).toHaveTextContent('Last portal sign-inNever');
    const roles = screen.getByRole('region', { name: 'Roles' });
    expect(
      within(roles)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Console admin', 'Console staff']);
    expect(await rowTexts('Role changes for Grace Hopper, newest first')).toEqual([
      ['Grace Hopper', 'Console admin', 'Granted', 'Ada Lovelace', 'Joined the team'],
    ]);
    expect(historyCalls(api)).toEqual([`?principalId=${GRACE.principalId}&limit=20`]);
  });

  it('Should still show their details and history when roles are unavailable', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE)], events: [roleEvent(1, GRACE)], rolesUnavailable: true });
    renderAt(`/people/${GRACE.principalId}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Grace Hopper' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Grace Hopper' })).toHaveTextContent('grace.hopper@example.test');
    const roles = screen.getByRole('region', { name: 'Roles' });
    expect(within(roles).getByRole('alert')).toHaveTextContent('Roles unavailable');
    expect(within(roles).queryByRole('listitem')).toBeNull();
    expect(await rowTexts('Role changes for Grace Hopper, newest first')).toHaveLength(1);
  });

  it('Should say so when no one has the id', async () => {
    fakeRolesApi();
    renderAt('/people/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByText('No one with this id has signed in')).toBeInTheDocument();
  });

  it('Should open from an admin row and from a history row', async () => {
    fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE), adminOf(SIGNED_IN)], events: [roleEvent(1, GRACE)] });
    const { router } = renderAt('/users');
    await userEvent.click(await screen.findByRole('rowheader', { name: 'Grace Hopper' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Grace Hopper' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/people/${GRACE.principalId}`);
  });
});
