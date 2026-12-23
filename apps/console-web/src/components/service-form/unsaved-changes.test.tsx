import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { HOUSING } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

const ID = 'svc-rent';
const AT = `${servicesPath}/${ID}`;
const KEEP_ALIVE = '/api/auth/keep-alive';
const MINUTES = 60_000;

async function openForm() {
  const user = userEvent.setup();
  const open = version('v-2', emptyContent('Rent grants'), { revision: 4 });
  const api = housingServices('editor', [service(ID, HOUSING.id, { open })]);
  const { router, queryClient } = renderAt(`${AT}/edit`);
  await screen.findByRole('button', { name: 'Save draft' });
  return { user, api, router, queryClient, path: () => router.state.location.pathname };
}
type User = ReturnType<typeof userEvent.setup>;

const nameField = () => within(screen.getByRole('region', { name: 'Name' })).getByRole('textbox');
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Save draft' }));
/** By the breadcrumb, whose last link is the service. */
const goBack = (user: User) =>
  user.click(
    within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
      .getAllByRole('link')
      .at(-1)!,
  );
const signInLink = () => screen.findByRole('link', { name: 'Sign in again in a new tab' });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('leaving the form (R35)', () => {
  it('Should ask before leaving with changes, and leave or stay as chosen', async () => {
    const { user, path } = await openForm();
    await user.type(nameField(), ' (new)');
    await goBack(user);
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(path()).toBe(`${AT}/edit`);
    expect(nameField()).toHaveValue('Rent grants (new)');
    await goBack(user);
    await user.click(
      within(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).getByRole('button', {
        name: 'Leave',
      }),
    );
    await waitFor(() => expect(path()).toBe(AT));
  });

  it('Should not ask after a save, or when a change was undone', async () => {
    const { user, path } = await openForm();
    await user.type(nameField(), '!');
    await user.keyboard('{Backspace}');
    await user.type(nameField(), '!');
    await save(user);
    await screen.findByText(/^Saved at/);
    await goBack(user);
    await waitFor(() => expect(path()).toBe(AT));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('a session that ends (R35, KTD14)', () => {
  it('Should keep a changed form after a save’s 401, and save once signed in from another tab', async () => {
    const { user, api, path } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.signedIn = false;
    await save(user);
    const link = await signInLink();
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('href', expect.stringContaining(encodeURIComponent(AT)));
    expect(path()).toBe(`${AT}/edit`);
    expect(nameField()).toHaveValue('Rent grants (mine)');
    api.signedIn = true;
    await save(user);
    await screen.findByText(/^Saved at/);
    expect(api.services[0]?.open?.content.name.en).toBe('Rent grants (mine)');
    expect(screen.queryByRole('link', { name: 'Sign in again in a new tab' })).toBeNull();
    expect(path()).toBe(`${AT}/edit`);
  });

  it('Should keep a changed form after a background request’s 401, until someone signs in again', async () => {
    const { user, api, queryClient, path } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.signedIn = false;
    await act(() => queryClient.invalidateQueries());
    await signInLink();
    expect(path()).toBe(`${AT}/edit`);
    expect(nameField()).toHaveValue('Rent grants (mine)');
    api.signedIn = true;
    act(() => void window.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Sign in again in a new tab' })).toBeNull());
    expect(nameField()).toHaveValue('Rent grants (mine)');
  });

  it('Should send an unchanged form to sign in', async () => {
    const { api, queryClient, path } = await openForm();
    api.signedIn = false;
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(path()).toBe('/login'));
  });

  it('Should send the person to sign in, asking once, when they leave a changed form', async () => {
    const { user, api, path } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.signedIn = false;
    await save(user);
    await signInLink();
    await goBack(user);
    await user.click(
      within(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).getByRole('button', {
        name: 'Leave',
      }),
    );
    await waitFor(() => expect(path()).toBe('/login'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('what a refetch can do to typed text', () => {
  it.each([
    ['an outage', () => nestError(503, 'down')],
    ['a lost role', () => nestError(403, 'x', 'Forbidden', 'workspace-not-member')],
  ])('Should keep it through %s when the workspace is read again', async (_what, respond) => {
    const { user, api, queryClient } = await openForm();
    await user.type(nameField(), ' (mine)');
    const typed = nameField();
    api.refuseNext('GET', `/api/v1/console/workspaces/${HOUSING.id}`, respond);
    await act(async () => {
      await queryClient.invalidateQueries();
      // React Query tells the page a moment after its reads settle.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(nameField()).toBe(typed);
    expect(typed).toHaveValue('Rent grants (mine)');
  });

  it('Should say it saved, not that an earlier read of the workspace failed', async () => {
    const { user, api, queryClient } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.refuseNext('GET', `/api/v1/console/workspaces/${HOUSING.id}`, () => nestError(503, 'down'));
    await act(async () => {
      await queryClient.invalidateQueries();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await save(user);
    expect(await screen.findByText(/^Saved at/)).toBeInTheDocument();
    expect(nameField()).toHaveValue('Rent grants (mine)');
  });

  it('Should keep it when the service has been submitted for review meanwhile', async () => {
    const { user, api, queryClient } = await openForm();
    await user.type(nameField(), ' (mine)');
    const open = version('v-2', emptyContent('Submitted'), { revision: 5, state: 'in_review' });
    api.services = [service(ID, HOUSING.id, { open })];
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit Submitted' })).toBeInTheDocument();
    expect(nameField()).toHaveValue('Rent grants (mine)');
  });

  it('Should open again with what was saved once the service comes back from review', async () => {
    const { user, api, queryClient } = await openForm();
    await user.type(nameField(), ' (saved)');
    await save(user);
    await screen.findByText(/^Saved at/);
    const saved = api.services[0]!;
    api.services = [{ ...saved, open: { ...saved.open!, state: 'in_review' } }];
    await act(() => queryClient.invalidateQueries());
    await screen.findByText(/This service is in review/);
    api.services = [saved];
    await act(() => queryClient.invalidateQueries());
    await screen.findByRole('button', { name: 'Save draft' });
    expect(nameField()).toHaveValue('Rent grants (saved)');
    await user.type(nameField(), '!');
    await save(user);
    expect(await screen.findByText(/^Saved at/)).toBeInTheDocument();
  });

  it('Should start from the draft as it is now, not as another page read it', async () => {
    const { user, api, path } = await openForm();
    await goBack(user);
    await waitFor(() => expect(path()).toBe(AT));
    const open = version('v-2', emptyContent('Edited elsewhere'), { revision: 9 });
    api.services = [service(ID, HOUSING.id, { open })];
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    await screen.findByRole('button', { name: 'Save draft' });
    expect(nameField()).toHaveValue('Edited elsewhere');
  });
});

async function openAt() {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
  const form = await openForm();
  return { ...form, renewals: () => form.api.callsTo('POST', KEEP_ALIVE).length };
}
const pass = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * MINUTES));

describe('keeping the session alive (R35)', () => {
  it('Should renew while someone types, at most once every 4 minutes', async () => {
    const { renewals } = await openAt();
    fireEvent.keyDown(nameField(), { key: 'a' });
    await pass(3);
    fireEvent.keyDown(nameField(), { key: 'b' });
    expect(renewals()).toBe(0);
    await pass(1);
    await waitFor(() => expect(renewals()).toBe(1));
    fireEvent.keyDown(nameField(), { key: 'c' });
    await pass(3);
    expect(renewals()).toBe(1);
  });

  it('Should not renew for a form nobody touches', async () => {
    const { renewals } = await openAt();
    await pass(40);
    expect(renewals()).toBe(0);
  });

  it('Should not renew while the tab is hidden', async () => {
    const { renewals } = await openAt();
    await pass(1);
    fireEvent.keyDown(nameField(), { key: 'a' });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await pass(20);
    expect(renewals()).toBe(0);
  });

  it('Should keep a changed form when a renewal finds the session ended', async () => {
    const { api, path } = await openAt();
    fireEvent.change(nameField(), { target: { value: 'Typed' } });
    api.signedIn = false;
    await pass(1);
    fireEvent.keyDown(nameField(), { key: 'a' });
    await pass(4);
    expect(await signInLink()).toBeInTheDocument();
    expect(path()).toBe(`${AT}/edit`);
    expect(nameField()).toHaveValue('Typed');
  });
});
