import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { fakePlatformWorkspaces, workspaceRoleEvent } from '../../test-support/fake-platform-workspaces';
import { GRANTS, HOUSING, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';

const PRIYA = person('Priya Patel', 'console-user');
const SAM = person('Sam Staff', 'console-user');

afterEach(() => {
  vi.restoreAllMocks();
});

const card = (name: string) => screen.findByRole('article', { name });
/** Waits for a count card to show `count`. */
async function expectCount(name: string, count: string) {
  const found = await card(name);
  await waitFor(() => expect(found).toHaveTextContent(count));
}

describe('Platform › Dashboard (R33)', () => {
  it('shows the workspace and console user counts, the latest role changes and Create workspace', async () => {
    fakePlatformWorkspaces({
      people: [PRIYA, SAM],
      workspaces: [workspaceRead(HOUSING), workspaceRead(GRANTS), workspaceRead(PARKS, { status: 'archived' })],
      roleEvents: [
        workspaceRoleEvent(1, PRIYA, { workspace: { id: HOUSING.id, name: HOUSING.name } }),
        workspaceRoleEvent(2, SAM, {
          role: 'console-staff',
          relation: 'staff',
          object: 'console:sdg',
          actor: { kind: 'system', principalId: null, name: null },
        }),
        workspaceRoleEvent(3, PRIYA, {
          action: 'revoke',
          workspace: { id: GRANTS.id, name: GRANTS.name },
          actor: { kind: 'system', principalId: null, name: null },
          reason: 'authz-reconcile --repair',
        }),
      ],
    });
    renderAt('/dashboard');
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    await expectCount('Active workspaces', '2');
    await expectCount('Archived workspaces', '1');
    await expectCount('Console users', '3');

    const table = await screen.findByRole('grid', { name: 'Latest role changes' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Priya Patel.*Workspace admin, Small Business Grants.*Revoked.*System \(sync job\)/),
      expect.stringMatching(/Sam Staff.*Console staff.*Granted.*System \(sign-in\)/),
      expect.stringMatching(/Priya Patel.*Workspace admin, Housing Supports.*Granted.*Ada Lovelace/),
    ]);
    expect(screen.getByRole('link', { name: 'All role history' })).toHaveAttribute('href', '/settings/role-history');
    expect(screen.getByRole('button', { name: 'Create workspace' })).toBeInTheDocument();
  });

  it('opens Create workspace from the dashboard and counts the new one', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({ people: [PRIYA] });
    renderAt('/dashboard');
    await expectCount('Active workspaces', '0');
    await user.click(screen.getByRole('button', { name: 'Create workspace' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create a workspace' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Housing Supports');
    await user.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), 'pri');
    await user.click(await within(dialog).findByRole('button', { name: /Priya Patel/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
    expect(await screen.findByText('Created Housing Supports.')).toBeInTheDocument();
    await expectCount('Active workspaces', '1');
  });

  it('offers a retry in place when the dashboard cannot be loaded', async () => {
    const api = fakePlatformWorkspaces();
    api.refuseNext('GET', '/api/v1/console/dashboard', () => nestError(503, 'Service Unavailable'));
    renderAt('/dashboard');
    const retry = await screen.findByRole('button', { name: /Try again/ });
    await userEvent.click(retry);
    await expectCount('Active workspaces', '0');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
