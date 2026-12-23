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
const RITA = person('Rita Resident', 'resident');

afterEach(() => {
  vi.restoreAllMocks();
});

/** Waits for the figure under a label to be `count`. */
async function expectCount(label: string, count: string) {
  const term = await screen.findByText(label, { selector: 'dt' });
  await waitFor(() => expect(term.nextElementSibling).toHaveTextContent(count));
}

describe('Platform › Dashboard (R33)', () => {
  it('shows the workspace and user counts and the latest role changes', async () => {
    fakePlatformWorkspaces({
      people: [PRIYA, SAM, RITA],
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
    await expectCount('Portal users', '1');

    const table = await screen.findByRole('grid', { name: 'Latest role changes' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Priya Patel.*Workspace admin, Small Business Grants.*Revoked.*System \(sync job\)/),
      expect.stringMatching(/Sam Staff.*Console staff.*Granted.*System \(sign-in\)/),
      expect.stringMatching(/Priya Patel.*Workspace admin, Housing Supports.*Granted.*Ada Lovelace/),
    ]);
    expect(screen.getByRole('link', { name: 'All role history' })).toHaveAttribute('href', '/settings/role-history');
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
