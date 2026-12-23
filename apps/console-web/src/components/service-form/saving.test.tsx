import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ConsoleService } from '../../api/services';
import type { WorkspaceRole } from '../../api/workspaces';
import { nestError } from '../../test-support/fake-console-api';
import { HOUSING, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, readyContent, service, version } from '../../test-support/service-fixtures';
import {
  ID,
  AT,
  DRAFT_API,
  draftOf,
  openForm,
  inSection,
  save,
  nameField,
  savedNote,
  channel,
} from '../../test-support/service-form';
import { housingServices } from '../../test-support/workspace-pages';

describe('saving (R8, R32, R34)', () => {
  it('Should send everything against the revision read, stay, and use the new revision next time', async () => {
    const { user, router, saves } = await openForm();
    await user.type(nameField(), ' and loans');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    await save(user);
    expect(await savedNote()).toHaveTextContent('7 sections are still needed before it can be published.');
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    await user.type(inSection('Description').getByRole('textbox'), 'Help with rent.');
    await save(user);
    expect(await savedNote()).toHaveTextContent('6 sections are still needed');
    expect(saves()).toMatchObject([
      { versionId: 'v-2', revision: 4, content: { name: { en: 'Rent grants and loans' }, description: null } },
      { versionId: 'v-2', revision: 5, content: { description: { en: 'Help with rent.' } } },
    ]);
    expect(router.state.location.pathname).toBe(`${AT}/edit`);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Edit Rent grants and loans');
  });

  it('Should send one save for two quick presses, and none when nothing changed', async () => {
    const { user, saves } = await openForm();
    await save(user);
    await savedNote();
    expect(saves()).toEqual([]);
    await user.type(nameField(), '!');
    const form = screen.getByRole('button', { name: 'Save draft' }).closest('form')!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await savedNote();
    expect(saves()).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Should name the web address that is refused, and move to it from the summary (R32)', async () => {
    const { user, saves } = await openForm({
      ...emptyContent('Rent grants'),
      hasChannel: [channel('https://one.example'), channel('https://two.example')],
    });
    const way = inSection('Ways to access it').getByRole('group', { name: 'Way to access it 2' });
    const address = within(way).getByRole('textbox', { name: 'Web address (optional)' });
    await user.clear(address);
    await user.type(address, 'http://two.example');
    await save(user);
    const summary = await screen.findByRole('region', { name: 'Problems to correct' });
    expect(summary).toHaveFocus();
    expect(within(summary).getByRole('listitem')).toHaveTextContent(
      'Way to access it 2, Web address: Enter a web address that starts with https://',
    );
    await user.click(within(summary).getByRole('link', { name: 'Way to access it 2, Web address' }));
    expect(address).toHaveFocus();
    expect(address).toHaveAccessibleDescription(/Enter a web address that starts with https/);
    await user.clear(address);
    await user.type(address, 'https://two.example/apply');
    expect(screen.queryByRole('region', { name: 'Problems to correct' })).toBeNull();
    await save(user);
    await savedNote();
    expect(saves()).toHaveLength(2);
  });

  it('Should name what a row lacks without sending it, and skip a row left blank', async () => {
    const { user, saves } = await openForm();
    await user.click(screen.getByRole('button', { name: 'Add a contact' }));
    await user.click(screen.getByRole('button', { name: 'Add a law' }));
    await user.type(
      inSection('Legislation').getByRole('textbox', { name: 'Web address (optional)' }),
      'https://laws.example',
    );
    await save(user);
    const summary = await screen.findByRole('region', { name: 'Problems to correct' });
    expect(
      within(summary)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Law 1, Name: Enter a name.']);
    expect(saves()).toEqual([]);
  });

  it('Should name the choice a refusal is about', async () => {
    const { user, api } = await openForm({
      ...emptyContent('Rent grants'),
      hasCompetentAuthority: [
        { id: 'org-housing', prefLabel: { en: 'BC Housing' }, homepage: null, retired: false },
        { id: 'org-health', prefLabel: { en: 'Ministry of Health' }, homepage: null, retired: false },
      ],
    });
    api.refuseNext('PUT', DRAFT_API, () => nestError(400, ['hasCompetentAuthority.1: This organization is retired']));
    await user.type(nameField(), '!');
    await save(user);
    expect(await screen.findByRole('region', { name: 'Problems to correct' })).toHaveTextContent(
      'Responsible organizations: Ministry of Health: This organization is retired',
    );
  });

  it('Should keep the text when the draft changed, and offer the latest one in a new tab (R34)', async () => {
    const { user, api, queryClient, saves } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.services = [draftOf(emptyContent('Rent grants (theirs)'), 5)];
    // A read in the background must not bring the text or the revision along.
    await queryClient.invalidateQueries();
    await save(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This draft has changed since you opened it');
    const link = within(alert).getByRole('link', { name: 'Open the latest draft in a new tab' });
    expect(link).toHaveAttribute('href', `${AT}/edit`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(nameField()).toHaveValue('Rent grants (mine)');
    expect(saves()).toMatchObject([{ revision: 4 }]);
    expect(api.services[0]?.open?.content.name.en).toBe('Rent grants (theirs)');
  });

  it('Should save again after a save whose answer was lost, and not call it someone else’s change', async () => {
    const { user, api, saves } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.refuseNext('PUT', DRAFT_API, () => {
      api.services = [draftOf(emptyContent('Rent grants (mine)'), 5)];
      return nestError(503, 'down');
    });
    await save(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your changes may not have been saved');
    await user.type(nameField(), '!');
    await save(user);
    await savedNote();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(saves()).toMatchObject([{ revision: 4 }, { revision: 4 }, { revision: 5 }]);
    expect(api.services[0]?.open?.content.name.en).toBe('Rent grants (mine)!');
  });

  it('Should still refuse to save over someone else’s change after a save went unanswered (R34)', async () => {
    const { user, api } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.refuseNext('PUT', DRAFT_API, () => {
      api.services = [draftOf(emptyContent('Rent grants (theirs)'), 5)];
      return nestError(503, 'down');
    });
    await save(user);
    await screen.findByRole('alert');
    await save(user);
    expect(await screen.findByText('This draft has changed since you opened it')).toBeInTheDocument();
    expect(api.services[0]?.open?.content.name.en).toBe('Rent grants (theirs)');
  });

  it('Should drop a row’s error with the row when the answer changes', async () => {
    const { user, saves } = await openForm();
    await user.click(inSection('Cost').getByRole('radio', { name: 'There is a cost' }));
    const add = inSection('Cost').queryByRole('textbox', { name: /Amount/ });
    if (!add) await user.click(inSection('Cost').getByRole('button', { name: 'Add a cost' }));
    await user.type(inSection('Cost').getByRole('textbox', { name: /Amount/ }), 'ten');
    await save(user);
    await screen.findByRole('region', { name: 'Problems to correct' });
    await user.click(inSection('Cost').getByRole('radio', { name: 'There is no cost' }));
    expect(screen.queryByRole('region', { name: 'Problems to correct' })).toBeNull();
    await save(user);
    await savedNote();
    expect(saves()).toHaveLength(1);
  });

  it('Should keep an edit made while a save is on its way as unsaved', async () => {
    const { user, api, saves } = await openForm();
    const { promise: waiting, resolve: answer } = Promise.withResolvers<void>();
    await user.type(nameField(), ' (one)');
    const { fetch: answered } = api;
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const response = await answered(...args);
      if (args[1]?.method === 'PUT') await waiting;
      return response;
    });
    await save(user);
    await user.type(nameField(), ' (two)');
    await act(async () => {
      answer();
      await waiting;
    });
    await waitFor(() => expect(api.services[0]?.open?.revision).toBe(5));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).not.toHaveAttribute('data-pending'));
    await save(user);
    await savedNote();
    expect(saves().at(-1)).toMatchObject({ revision: 5, content: { name: { en: 'Rent grants (one) (two)' } } });
  });

  it.each([
    ['submitted for review', () => nestError(409, 'x', 'Conflict', 'service-in-review'), 'This service is in review'],
    ['unavailable', () => nestError(503, 'down'), 'Your changes may not have been saved'],
    ['blocked by the firewall', () => new Response('<html></html>', { status: 403 }), 'The save was blocked'],
    ['deleted', () => nestError(404, 'No such service'), 'This service is no longer in this workspace'],
    [
      'in an archived workspace',
      () => nestError(403, 'x', 'Forbidden', 'workspace-archived'),
      'You can’t save this service',
    ],
  ])('Should keep the text when the service is %s', async (_what, respond, title) => {
    const { user, api } = await openForm();
    await user.type(nameField(), ' (mine)');
    api.refuseNext('PUT', DRAFT_API, respond);
    await save(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(title);
    expect(nameField()).toHaveValue('Rent grants (mine)');
  });
});

describe('when there is no form (R18, R24, AE4)', () => {
  it.each<[string, WorkspaceRole, ConsoleService, RegExp]>([
    ['a viewer', 'viewer', draftOf(emptyContent('Rent grants')), /You can read this service, but not change it/],
    [
      'a submitted service',
      'editor',
      service(ID, HOUSING.id, { open: version('v-2', readyContent('Rent grants'), { state: 'in_review' }) }),
      /is in review.*Withdraw it/,
    ],
    [
      'a service with no draft',
      'admin',
      service(ID, HOUSING.id, { published: version('v-1', readyContent('Rent grants'), { state: 'published' }) }),
      /There is no draft to edit. Start a draft/,
    ],
  ])('Should say what to do for %s', async (_who, role, found, text) => {
    housingServices(role, [found]);
    renderAt(`${AT}/edit`);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
        .getAllByRole('link')
        .at(-1),
    ).toHaveAttribute('href', AT);
  });

  it('Should show none in an archived workspace, even to a platform admin', async () => {
    const api = housingServices('platform', [draftOf(emptyContent('Rent grants'))]);
    api.workspaces = [workspaceRead(HOUSING, { status: 'archived' })];
    renderAt(`${AT}/edit`);
    expect(await screen.findByText(/You can read this service, but not change it/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  });

  it('Should show the reviewer’s comment above the form (R16)', async () => {
    const open = version('v-2', emptyContent('Rent grants'), { returnComment: 'Say who qualifies.' });
    housingServices('editor', [service(ID, HOUSING.id, { open })]);
    renderAt(`${AT}/edit`);
    expect(await screen.findByText('Say who qualifies.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument());
  });
});
