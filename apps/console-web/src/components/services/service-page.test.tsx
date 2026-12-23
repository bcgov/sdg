import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { fakePlatformWorkspaces } from '../../test-support/fake-platform-workspaces';
import { HOUSING, PARKS, GRANTS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, readyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, SERVICES_API, servicesPath } from '../../test-support/workspace-pages';

const ID = 'svc-rent';
const AT = `${servicesPath}/${ID}`;
const API = `${SERVICES_API}/${ID}`;
const DRAFT = version('v-2', readyContent('Rent grants'), { revision: 4 });
const LIVE = version('v-1', readyContent('Rent help'), { state: 'published' });

const never = service(ID, HOUSING.id, { open: DRAFT });
const submitted = service(ID, HOUSING.id, { open: { ...DRAFT, state: 'in_review' } });
const liveWithDraft = service(ID, HOUSING.id, { open: DRAFT, published: LIVE });
const live = service(ID, HOUSING.id, { published: LIVE });
const unpublished = service(ID, HOUSING.id, { published: LIVE, status: 'unpublished' });

afterEach(() => {
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

const press = async (user: User, name: string) => user.click(await screen.findByRole('button', { name }));

async function confirm(user: User, action: string, title: string) {
  await press(user, action);
  const dialog = await screen.findByRole('alertdialog', { name: title });
  await user.click(within(dialog).getByRole('button', { name: action }));
}

/** The service's actions, in order: the header is a region named by the service. */
async function actions(name: string) {
  const header = await screen.findByRole('region', { name });
  return [...header.querySelectorAll('button, a')].map((control) => control.textContent);
}

describe('what each role can do with a service (R15, R17, R18, R20, R23, R24, R26)', () => {
  it.each([
    ['editor', 'a draft', never, ['Edit', 'Submit for review', 'Delete']],
    ['admin', 'a draft', never, ['Edit', 'Submit for review', 'Publish', 'Delete']],
    ['platform', 'a draft', never, ['Edit', 'Submit for review', 'Publish', 'Move', 'Delete']],
    ['editor', 'a submitted service', submitted, ['Withdraw', 'Delete']],
    ['admin', 'a submitted service', submitted, ['Withdraw', 'Return', 'Publish', 'Delete']],
    ['editor', 'a published service with a draft', liveWithDraft, ['Edit', 'Submit for review', 'Discard draft']],
    [
      'admin',
      'a published service with a draft',
      liveWithDraft,
      ['Edit', 'Submit for review', 'Publish', 'Discard draft', 'Unpublish'],
    ],
    ['editor', 'a published service', live, ['Start a draft']],
    ['admin', 'a published service', live, ['Start a draft', 'Unpublish']],
    ['editor', 'an unpublished service', unpublished, ['Start a draft']],
    ['admin', 'an unpublished service', unpublished, ['Start a draft', 'Publish again']],
  ] as const)('%s, %s', async (role, _what, found, expected) => {
    housingServices(role, [found]);
    renderAt(AT);
    expect(await actions(found.open ? 'Rent grants' : 'Rent help')).toEqual(expected);
  });

  it.each([never, submitted, liveWithDraft, live, unpublished])(
    'gives a viewer the guide and history, and nothing that changes them (R24)',
    async (found) => {
      const user = userEvent.setup();
      housingServices('viewer', [found]);
      renderAt(AT);
      expect(await actions(found.open ? 'Rent grants' : 'Rent help')).toEqual([]);
      expect(await screen.findByRole('tabpanel', { name: 'Guide' })).toHaveTextContent('Help with rent.');
      await user.click(screen.getByRole('tab', { name: 'History' }));
      expect(await screen.findByRole('grid', { name: 'History' })).toBeInTheDocument();
    },
  );

  it('offers nothing in an archived workspace, not even to a platform admin', async () => {
    const api = housingServices('platform', [never]);
    api.workspaces = [workspaceRead(HOUSING, { status: 'archived' })];
    renderAt(AT);
    expect(await actions('Rent grants')).toEqual([]);
  });
});

describe('reviewing and publishing (F1, F2)', () => {
  it('submits the version and revision on the page, and withdraws it', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [never]);
    renderAt(AT);
    await press(user, 'Submit for review');
    expect(await screen.findByText('Submitted Rent grants for review.')).toBeInTheDocument();
    expect(screen.getByText('In review')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(api.callsTo('POST', `${API}/submit`)[0]?.body).toEqual({ versionId: 'v-2', revision: 4 });
    await press(user, 'Withdraw');
    expect(await screen.findByText('Withdrew Rent grants from review.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', `${AT}/edit`);
  });

  it('returns with a comment, which is required and shows on the page (R16)', async () => {
    const user = userEvent.setup();
    const api = housingServices('admin', [submitted]);
    renderAt(AT);
    await press(user, 'Return');
    const dialog = await screen.findByRole('dialog', { name: 'Return Rent grants?' });
    const comment = within(dialog).getByRole('textbox', { name: 'Comment' });
    await user.click(within(dialog).getByRole('button', { name: 'Return' }));
    expect(comment).toHaveAccessibleDescription(/Enter a comment/);
    expect(api.callsTo('POST', `${API}/return`)).toEqual([]);
    await user.type(comment, 'Say who qualifies.');
    await user.click(within(dialog).getByRole('button', { name: 'Return' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Returned')).toBeInTheDocument();
    expect(screen.getByText('Say who qualifies.')).toBeInTheDocument();
    expect(api.callsTo('POST', `${API}/return`)[0]?.body).toEqual({
      versionId: 'v-2',
      revision: 4,
      comment: 'Say who qualifies.',
    });
  });

  it('keeps the comment when the draft changed, for the next try', async () => {
    const user = userEvent.setup();
    const api = housingServices('admin', [submitted]);
    renderAt(AT);
    await press(user, 'Return');
    await user.type(await screen.findByRole('textbox', { name: 'Comment' }), 'Say who qualifies.');
    api.services = [service(ID, HOUSING.id, { open: { ...DRAFT, state: 'in_review', revision: 5 } })];
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Return' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone changed Rent grants');
    await press(user, 'Return');
    expect(await screen.findByRole('textbox', { name: 'Comment' })).toHaveValue('Say who qualifies.');
  });

  it('publishes after a confirmation, unpublishes and publishes again (R17, R20)', async () => {
    const user = userEvent.setup();
    const api = housingServices('admin', [never]);
    renderAt(AT);
    await confirm(user, 'Publish', 'Publish Rent grants?');
    expect(await screen.findByText('Published Rent grants.')).toBeInTheDocument();
    expect(screen.getByText('Published')).toBeInTheDocument();
    expect(api.callsTo('POST', `${API}/publish`)[0]?.body).toEqual({ versionId: 'v-2', revision: 4 });
    await confirm(user, 'Unpublish', 'Unpublish Rent grants?');
    expect(await screen.findByText('Unpublished Rent grants.')).toBeInTheDocument();
    await press(user, 'Publish again');
    expect(await screen.findByText('Published Rent grants again.')).toBeInTheDocument();
  });

  it('refuses to publish a draft that changed while its confirmation was open, and shows the new one (R34)', async () => {
    const user = userEvent.setup();
    const api = housingServices('admin', [never]);
    const { queryClient } = renderAt(AT);
    await press(user, 'Publish');
    const dialog = await screen.findByRole('alertdialog');
    api.services = [service(ID, HOUSING.id, { open: version('v-2', readyContent('Rent loans'), { revision: 5 }) })];
    await queryClient.invalidateQueries();
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Someone changed .*page now shows the latest version/);
    expect(api.callsTo('POST', `${API}/publish`)[0]?.body).toEqual({ versionId: 'v-2', revision: 4 });
    expect(screen.getByRole('heading', { level: 1, name: 'Rent loans' })).toBeInTheDocument();
    expect(api.services[0]?.status).toBe('unpublished');
  });

  it('lists what an incomplete draft still needs, each a link into the form (R8, AE1)', async () => {
    const user = userEvent.setup();
    const content = readyContent('Rent grants', {
      description: null,
      sdg: { answers: { holdsRequirement: 'none', hasInputType: 'none', hasCost: null } },
    });
    const api = housingServices('admin', [service(ID, HOUSING.id, { open: version('v-2', content) })]);
    renderAt(AT);
    await confirm(user, 'Publish', 'Publish Rent grants?');
    const alert = await screen.findByRole('alert');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const links = within(alert).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Description', `${AT}/edit#description`],
      ['Cost', `${AT}/edit#hasCost`],
    ]);
    expect(api.services[0]?.status).toBe('unpublished');
  });

  it('says so when the service is unavailable, and a retry sends it again', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [never]);
    api.refuseNext('POST', `${API}/submit`, () => nestError(503, 'down'));
    renderAt(AT);
    await press(user, 'Submit for review');
    await user.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Submitted Rent grants for review.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('drafts, deleting and moving (R19, R23, R26)', () => {
  it('starts a draft from the published version and opens its form', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [live]);
    const { router } = renderAt(AT);
    await press(user, 'Start a draft');
    await waitFor(() => expect(router.state.location.pathname).toBe(`${AT}/edit`));
    expect(api.services[0]?.open?.content.name.en).toBe('Rent help');
  });

  it('discards a draft after a confirmation, leaving the published version (AE11)', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [liveWithDraft]);
    renderAt(AT);
    await confirm(user, 'Discard draft', 'Discard the draft of Rent grants?');
    expect(await screen.findByRole('heading', { level: 1, name: 'Rent help' })).toBeInTheDocument();
    expect(screen.getByText('Discarded the draft of Rent grants.')).toBeInTheDocument();
    expect(screen.queryByText('Draft')).toBeNull();
    expect(api.calls.find(({ method }) => method === 'DELETE')?.path).toBe(`${API}/draft?versionId=v-2&revision=4`);
  });

  it('deletes after a confirmation and goes back to the list, which says so (AE5)', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [never]);
    const { router } = renderAt(AT);
    await confirm(user, 'Delete', 'Delete Rent grants?');
    await waitFor(() => expect(router.state.location.pathname).toBe(servicesPath));
    expect(await screen.findByText('Deleted Rent grants.')).toBeInTheDocument();
    expect(api.services).toEqual([]);
  });

  it('does not delete a draft that changed after the page was read (R34)', async () => {
    const user = userEvent.setup();
    const api = housingServices('editor', [never]);
    renderAt(AT);
    await screen.findByRole('region', { name: 'Rent grants' });
    const changed = { ...never, open: { ...never.open!, revision: never.open!.revision + 1 } };
    api.services = [changed];
    await confirm(user, 'Delete', 'Delete Rent grants?');
    expect(await screen.findByText('Someone changed Rent grants')).toBeInTheDocument();
    expect(api.services).toEqual([changed]);
  });

  it('moves to another active workspace, the only ones offered (R26)', async () => {
    const user = userEvent.setup();
    const api = housingServices('platform', [liveWithDraft]);
    fakePlatformWorkspaces({
      consoleApi: api,
      workspaces: [workspaceRead(GRANTS), workspaceRead(PARKS, { status: 'archived' })],
    });
    const { router } = renderAt(AT);
    await press(user, 'Move');
    const dialog = await screen.findByRole('dialog', { name: 'Move Rent grants' });
    await user.click(await within(dialog).findByRole('button', { name: /Workspace/ }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([GRANTS.name]);
    await user.click(screen.getByRole('option', { name: GRANTS.name }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(servicesPath));
    expect(await screen.findByText(`Moved Rent grants to ${GRANTS.name}.`)).toBeInTheDocument();
    expect(api.callsTo('POST', `${API}/move`)[0]?.body).toEqual({ workspaceId: GRANTS.id });
  });
});

describe('a service that can’t be shown', () => {
  it('has its own “not found”, apart from the workspace’s', async () => {
    housingServices('viewer', []);
    renderAt(AT);
    expect(await screen.findByText(/There is no such service in this workspace/)).toBeInTheDocument();
    expect(screen.queryByText("This workspace doesn't exist")).toBeNull();
  });

  it('replaces a page left open once someone deletes the service', async () => {
    const api = housingServices('viewer', [never]);
    const { queryClient } = renderAt(AT);
    await screen.findByRole('region', { name: 'Rent grants' });
    api.services = [];
    await queryClient.invalidateQueries();
    expect(await screen.findByText(/There is no such service in this workspace/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Rent grants' })).toBeNull();
  });

  it('leaves an empty draft readable', async () => {
    housingServices('viewer', [service(ID, HOUSING.id, { open: version('v', emptyContent('New one')) })]);
    renderAt(AT);
    expect(await screen.findByRole('region', { name: 'New one' })).toBeInTheDocument();
  });
});
