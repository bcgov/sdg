import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { fakeConsoleApi } from '../../test-support/fake-console-api';
import { HOUSING, workspaceRead } from '../../test-support/fake-workspaces';
import { renderShell } from '../../test-support/shell';

const titles = () => screen.getAllByRole('heading', { level: 1 }).map((title) => title.textContent);

describe('the page header', () => {
  it('heads the main area with the page title and puts the page’s action beside it', async () => {
    await renderShell('/settings/feature-flags');
    const title = await within(screen.getByRole('main')).findByRole('heading', { level: 1, name: 'Feature flags' });
    const text = title.parentElement!;
    expect(text).toHaveTextContent(/Turn features on or off/);
    const row = within(text.parentElement!);
    expect(row.getByRole('button', { name: 'Create feature flag' })).toBeInTheDocument();
  });

  it('gives way to a detail page’s own heading, and comes back on the next page', async () => {
    const api = fakeConsoleApi({ workspaces: [workspaceRead(HOUSING)] });
    const { router } = await renderShell(`/workspaces/${HOUSING.id}`, api);
    expect(titles()).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(titles()).toEqual([HOUSING.name]);

    await router.navigate({ to: '/help' });
    await waitFor(() => expect(titles()).toEqual(['Get help']));
  });

  it('still names a detail page whose subject doesn’t exist', async () => {
    await renderShell('/workspaces/00000000-0000-4000-8000-000000000000', fakeConsoleApi({ workspaces: [] }));
    expect(await screen.findByText('There is no such workspace.')).toBeInTheDocument();
    expect(titles()).toEqual(['Workspace']);
  });
});
