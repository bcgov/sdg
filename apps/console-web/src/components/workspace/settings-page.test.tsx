import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { member, PRIYA } from '../../test-support/fake-members';
import { GRANTS, HOUSING, workspaceRead } from '../../test-support/fake-workspaces';
import { renderShell } from '../../test-support/shell';
import { housingWith } from '../../test-support/workspace-pages';

const settingsPath = `/w/${HOUSING.id}/settings`;

describe('a workspace’s Settings (R14, R27)', () => {
  it('saves a new name and description, and the switcher’s list refetches', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', []);
    await renderShell(settingsPath, api);
    const name = await screen.findByRole('textbox', { name: /^Name/ });
    await user.clear(name);
    await user.type(name, 'Housing Help');
    await user.type(screen.getByRole('textbox', { name: /Description/ }), 'Rent supplements');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText("The workspace's details were saved.")).toBeInTheDocument();
    expect(api.callsTo('PATCH', `/api/v1/console/workspaces/${HOUSING.id}`).map(({ body }) => body)).toEqual([
      { name: 'Housing Help', description: 'Rent supplements' },
    ]);
  });

  it('shows a taken name as the field’s error and keeps what was typed', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', []);
    api.workspaces = [...api.workspaces, workspaceRead(GRANTS)];
    await renderShell(settingsPath, api);
    const name = await screen.findByRole('textbox', { name: /^Name/ });
    await user.clear(name);
    await user.type(name, GRANTS.name.toUpperCase());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(expect.stringContaining('A workspace with this name already exists'));
    expect(name).toHaveValue(GRANTS.name.toUpperCase());
  });

  it.each(['editor', 'viewer'] as const)('refuses an %s in place, with no form', async (role) => {
    const { sidebar } = await renderShell(settingsPath, housingWith(role, [member(PRIYA, 'admin')]));
    expect(
      await screen.findByRole('heading', { level: 2, name: "Your role doesn't include this page" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    const nav = within(sidebar).getByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  });
});
