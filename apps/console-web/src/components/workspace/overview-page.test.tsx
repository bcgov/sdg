import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { member, PRIYA, TAYLOR } from '../../test-support/fake-members';
import { HOUSING } from '../../test-support/fake-workspaces';
import { renderShell } from '../../test-support/shell';
import { housingWith } from '../../test-support/workspace-pages';

describe('a workspace’s Overview (R27)', () => {
  it('shows the name, description, member count and that services are coming', async () => {
    const api = housingWith('viewer', [member(PRIYA, 'admin'), member(TAYLOR, 'editor')]);
    api.workspaces = api.workspaces.map((workspace) => ({ ...workspace, description: 'Rent supplements and more' }));
    await renderShell(`/w/${HOUSING.id}/overview`, api);

    const details = await screen.findByRole('article', { name: HOUSING.name });
    expect(within(details).getByText('Rent supplements and more')).toBeInTheDocument();
    expect(within(details).getByText('3 members')).toBeInTheDocument();
    const services = screen.getByRole('article', { name: 'Services' });
    expect(services).toHaveTextContent(/Services are coming/);
  });

  it('says when a workspace has no description', async () => {
    await renderShell(`/w/${HOUSING.id}/overview`, housingWith('admin', []));
    const details = await screen.findByRole('article', { name: HOUSING.name });
    expect(within(details).getByText('No description yet.')).toBeInTheDocument();
    expect(within(details).getByText('1 member')).toBeInTheDocument();
  });
});
