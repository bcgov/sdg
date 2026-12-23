import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { adminOf, fakeRolesApi, roleEvent } from '../../test-support/fake-roles-api';
import { renderAt } from '../../test-support/render';

const HISTORY = '/api/v1/console/role-history';
const GRACE = person('Grace Hopper', 'console-user');
const PERSON_PATH = `/api/v1/console/people/${GRACE.principalId}`;
const CAPTION = 'Role changes for Grace Hopper, newest first';

async function reasons() {
  const table = await screen.findByRole('grid', { name: CAPTION });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelectorAll('td')[5]?.textContent);
}

describe('a person’s page when loading fails', () => {
  it('Should show a retryable "temporarily unavailable" on a 503, then the person after Try again', async () => {
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE)] });
    api.refuseNext('GET', PERSON_PATH, () => nestError(503, 'Service Unavailable'));
    const { router } = renderAt(`/people/${GRACE.principalId}`);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The service is temporarily unavailable');
    expect(alert).toHaveTextContent("This person couldn't be loaded. Try again in a moment.");
    await userEvent.click(within(alert).getByRole('button', { name: /Try again/ }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Grace Hopper' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/people/${GRACE.principalId}`);
    expect(api.callsTo('GET', PERSON_PATH)).toHaveLength(2);
  });

  it('Should say not authorized, with no retry, on a 403 other than console-admin-required', async () => {
    const api = fakeRolesApi({ people: [GRACE] });
    api.refuseNext('GET', PERSON_PATH, () => nestError(403, 'Nope', 'Forbidden', 'something-new'));
    renderAt(`/people/${GRACE.principalId}`);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not authorized');
    expect(alert).toHaveTextContent("you aren't authorized to see it");
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1, name: 'Grace Hopper' })).toBeNull();
  });
});

describe('a person’s history paging', () => {
  it('Should page their history through the h. params in the URL', async () => {
    const events = Array.from({ length: 25 }, (_, index) => roleEvent(index + 1, GRACE, { reason: `r${index + 1}` }));
    const api = fakeRolesApi({ people: [GRACE], admins: [adminOf(GRACE)], events });
    const { router } = renderAt(`/people/${GRACE.principalId}`);
    expect((await reasons())[0]).toBe('r25');

    await userEvent.click(screen.getByRole('button', { name: 'Older' }));

    await waitFor(async () => expect((await reasons())[0]).toBe('r5'));
    expect(router.state.location.pathname).toBe(`/people/${GRACE.principalId}`);
    expect(router.state.location.search).toEqual({ 'h.before': '6' });
    expect(api.callsTo('GET', HISTORY).at(-1)?.path).toBe(
      `${HISTORY}?principalId=${GRACE.principalId}&limit=20&before=6`,
    );
  });
});
