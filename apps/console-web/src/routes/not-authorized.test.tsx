import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as api from '../auth/api';
import { fakeConsoleApi } from '../test-support/fake-console-api';
import { renderAt } from '../test-support/render';

afterEach(() => {
  vi.restoreAllMocks();
});

const TITLE = 'You don’t have access to SDG Console';

describe('not-authorized page (R9)', () => {
  it('says the account has no console access and an admin can grant it', async () => {
    renderAt('/not-authorized');
    const main = await screen.findByRole('main');
    const card = within(main);
    expect(await card.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main).toHaveTextContent('Your account doesn’t currently have access to SDG Console.');
    expect(main).toHaveTextContent('Ask an admin to grant you access, then sign in again.');
    expect(main).not.toHaveTextContent('the attempt was recorded');
    expect(main).not.toHaveTextContent('admin client role');
    expect(main.querySelector('img[src="/favicon.svg"]')).toHaveAttribute('alt', '');
    expect(screen.queryByRole('banner')).toBeNull();
    expect(card.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Sign in with a different account' })).toHaveAttribute(
      'href',
      '/api/auth/login?returnTo=%2F',
    );
  });

  it('asks a staff member the console is not enabled for to contact a console admin (R10, AE2)', async () => {
    renderAt('/not-authorized?reason=self-service-not-enabled');
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(main).toHaveTextContent('Your account doesn’t have access to SDG Console yet.');
    expect(main).toHaveTextContent('Contact a console admin to ask for access, then sign in again.');
    expect(main).not.toHaveTextContent('Ask an admin to grant you access');
    expect(main.textContent).not.toMatch(/self.?service|flag/i);
  });

  it('says the console is not open to staff right now when it is closed (R10, AE1)', async () => {
    renderAt('/not-authorized?reason=console-closed');
    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { level: 1, name: 'SDG Console isn’t open right now' }),
    ).toBeInTheDocument();
    expect(main).toHaveTextContent('SDG Console isn’t open to staff right now.');
    expect(main).toHaveTextContent('Try again later.');
    expect(main.textContent).not.toMatch(/self.?service|flag/i);
    expect(within(main).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it.each(['console-admin-required', 'something-new'])('shows the no-access message for reason %s', async (reason) => {
    renderAt(`/not-authorized?reason=${reason}`);
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(main).toHaveTextContent('Your account doesn’t currently have access to SDG Console.');
    expect(main).toHaveTextContent('Ask an admin to grant you access, then sign in again.');
  });

  it("signs out through console-api's logout, which returns Keycloak's logout URL when a session exists", async () => {
    const navigate = vi.fn<(url: string) => void>();
    const realLogout = api.logout;
    const logout = vi.spyOn(api, 'logout').mockImplementation((onSignedOut) => realLogout(onSignedOut, navigate));
    const consoleApi = fakeConsoleApi({ signedIn: false });
    renderAt('/not-authorized');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(consoleApi.callsTo('POST', '/api/auth/logout')).toHaveLength(1);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('signs a revoked admin who still has a session out through Keycloak (AE6)', async () => {
    const navigate = vi.fn<(url: string) => void>();
    const realLogout = api.logout;
    vi.spyOn(api, 'logout').mockImplementation((onSignedOut) => realLogout(onSignedOut, navigate));
    const consoleApi = fakeConsoleApi({ signedIn: true });
    consoleApi.refuseNext('POST', '/api/auth/logout', () =>
      Response.json({ redirectUrl: 'https://keycloak.example.test/logout' }),
    );
    renderAt('/not-authorized');
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(consoleApi.callsTo('POST', '/api/auth/logout')).toHaveLength(1);
    expect(navigate).toHaveBeenCalledWith('https://keycloak.example.test/logout');
  });
});
