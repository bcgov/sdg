import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { member, PRIYA, TAYLOR } from '../../test-support/fake-members';
import { HOUSING } from '../../test-support/fake-workspaces';
import { readyContent, service, version } from '../../test-support/service-fixtures';
import { renderShell } from '../../test-support/shell';
import { housingServices, housingWith, servicesPath } from '../../test-support/workspace-pages';

const waiting = (id: string) =>
  service(id, HOUSING.id, { open: version(`${id}-v`, readyContent(id), { state: 'in_review' }) });

describe('a workspace’s Overview (R27)', () => {
  it('shows the name, description and member count', async () => {
    const api = housingWith('viewer', [member(PRIYA, 'admin'), member(TAYLOR, 'editor')]);
    api.workspaces = api.workspaces.map((workspace) => ({ ...workspace, description: 'Rent supplements and more' }));
    await renderShell(`/w/${HOUSING.id}/overview`, api);

    const details = await screen.findByRole('article', { name: HOUSING.name });
    expect(within(details).getByText('Rent supplements and more')).toBeInTheDocument();
    expect(within(details).getByText('3 members')).toBeInTheDocument();
  });

  it('links to Services and to the ones waiting for review, with how many there are (R21)', async () => {
    const draft = service('c', HOUSING.id, { open: version('c-v', readyContent('c')) });
    await renderShell(`/w/${HOUSING.id}/overview`, housingServices('admin', [waiting('a'), waiting('b'), draft]));
    const card = await screen.findByRole('article', { name: 'Services' });
    expect(within(card).getByRole('link', { name: 'Go to services' })).toHaveAttribute('href', servicesPath);
    expect(await within(card).findByRole('link', { name: '2 services are waiting for review' })).toHaveAttribute(
      'href',
      `${servicesPath}?state=in_review`,
    );
  });

  it('says when nothing is waiting for review', async () => {
    await renderShell(`/w/${HOUSING.id}/overview`, housingServices('viewer', []));
    expect(await screen.findByText('No services are waiting for review.')).toBeInTheDocument();
  });

  it('says when a workspace has no description', async () => {
    await renderShell(`/w/${HOUSING.id}/overview`, housingWith('admin', []));
    const details = await screen.findByRole('article', { name: HOUSING.name });
    expect(within(details).getByText('No description yet.')).toBeInTheDocument();
    expect(within(details).getByText('1 member')).toBeInTheDocument();
  });
});
