import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { fakePlatformWorkspaces } from '../../test-support/fake-platform-workspaces';
import { GRANTS, HOUSING, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { readyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, SERVICES_API, servicesPath } from '../../test-support/workspace-pages';

const ID = 'svc-rent';
const AT = `${servicesPath}/${ID}`;
const API = `${SERVICES_API}/${ID}`;
const DRAFT = version('v-2', readyContent('Rent grants'), { revision: 4 });
const LIVE = version('v-1', readyContent('Rent help'), { state: 'published' });

const never = service(ID, HOUSING.id, { open: DRAFT });
const submitted = service(ID, HOUSING.id, { open: { ...DRAFT, state: 'in_review' } });
const liveWithDraft = service(ID, HOUSING.id, { open: DRAFT, published: LIVE });
const unpublished = service(ID, HOUSING.id, { published: LIVE, status: 'unpublished' });

type User = ReturnType<typeof userEvent.setup>;

const press = async (user: User, name: string) => user.click(await screen.findByRole('button', { name }));

describe('a change that comes too late', () => {
  it.each([
    ['admin', 'Return'],
    ['editor', 'Withdraw'],
  ] as const)('tells an %s that it is no longer in review when %s comes too late', async (role, action) => {
    const user = userEvent.setup();
    const api = housingServices(role, [submitted]);
    renderAt(AT);
    await screen.findByRole('button', { name: action });
    api.services = [never];
    api.refuseNext('POST', `${API}/${action.toLowerCase()}`, () =>
      nestError(409, 'This service isn’t in review', 'Conflict', 'service-not-in-review'),
    );
    await press(user, action);
    if (action === 'Return') {
      await user.type(await screen.findByRole('textbox', { name: 'Comment' }), 'Say who qualifies.');
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: action }));
    }
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Rent grants is no longer in review');
    expect(alert).toHaveTextContent('Someone already withdrew or returned it. This page now shows the latest version.');
    expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
  });

  it('says why a service that was never published can’t be published again', async () => {
    const user = userEvent.setup();
    const api = housingServices('admin', [unpublished]);
    api.refuseNext('POST', `${API}/republish`, () => nestError(409, 'No version', 'Conflict', 'not-publishable'));
    renderAt(AT);
    await press(user, 'Publish again');
    expect(await screen.findByRole('alert')).toHaveTextContent('Rent help has no published version');
  });

  it('says so when the workspace chosen was archived meanwhile', async () => {
    const user = userEvent.setup();
    const api = housingServices('platform', [liveWithDraft]);
    fakePlatformWorkspaces({ consoleApi: api, workspaces: [workspaceRead(GRANTS)] });
    renderAt(AT);
    await press(user, 'Move');
    const dialog = await screen.findByRole('dialog', { name: 'Move Rent grants' });
    await user.click(await within(dialog).findByRole('button', { name: /Workspace/ }));
    await user.click(await screen.findByRole('option', { name: GRANTS.name }));
    api.refuseNext('POST', `${API}/move`, () => nestError(409, 'Archived', 'Conflict', 'destination-archived'));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That workspace has been archived. Choose another one.');
  });
});
