import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/http';
import { App } from '../app';
import { createAppRouter } from '../router';
import { announceSessionEnded, openSessionChannel, SESSION_CHANNEL } from './session-channel';
import { currentUserQueryKey } from './use-current-user';

vi.mock('../components/devtools', () => ({ Devtools: () => null }));

const user = { id: 'p-1', name: 'Ada Lovelace', email: 'ada@example.com' };
const fullProfile = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phoneNumber: null,
  birthdate: null,
  gender: null,
  address: null,
};

const status = (code: number): Response => Response.json({ statusCode: code }, { status: code });

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/** portal-api answers by path; `answers` can change during a test. */
function stubApi(answers: Record<string, () => Response>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input) => Promise.resolve(answers[urlOf(input)]?.() ?? status(404))),
  );
}

function renderAt(path: string) {
  const queryClient = new QueryClient();
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) });
  // jsdom can't leave the page: record full-page navigations (the login redirect) instead of performing them.
  const documentNavigations: string[] = [];
  const original = router.navigate.bind(router);
  vi.spyOn(router, 'navigate').mockImplementation(async (options) => {
    if (options.reloadDocument && options.href) {
      documentNavigations.push(options.href);
      return;
    }
    return original(options);
  });
  render(<App queryClient={queryClient} router={router} />);
  return { queryClient, router, documentNavigations };
}

/** Lets BroadcastChannel messages arrive. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

const sessionEnded = (queryClient: QueryClient, key: string) =>
  queryClient
    .fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(new ApiError('session-ended', 401)), retry: false })
    .catch(() => undefined);

describe('useSessionEndedRedirect', () => {
  it('sends a resident whose session ended on Settings to sign in, returning to Settings, with no error shown', async () => {
    stubApi({ '/api/auth/me': () => Response.json(user), '/api/v1/portal/profile': () => status(401) });
    const { queryClient, documentNavigations } = renderAt('/settings?tab=profile');

    await waitFor(() => expect(documentNavigations).toEqual(['/api/auth/login?returnTo=%2Fsettings%3Ftab%3Dprofile']));
    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
    expect(screen.queryByText('We couldn’t load your details')).not.toBeInTheDocument();
  });

  it('keeps the resident on Settings with its error state when portal-api is unavailable', async () => {
    stubApi({ '/api/auth/me': () => Response.json(user), '/api/v1/portal/profile': () => status(503) });
    const { queryClient, documentNavigations } = renderAt('/settings');

    const profile = await screen.findByRole('region', { name: 'Profile' });
    expect(await within(profile).findByText('We couldn’t load your details')).toBeInTheDocument();
    expect(documentNavigations).toEqual([]);
    expect(queryClient.getQueryData(currentUserQueryKey)).toEqual(user);
  });

  it('redirects once when several calls find the session ended', async () => {
    stubApi({ '/api/auth/me': () => Response.json(user), '/api/v1/portal/profile': () => Response.json(fullProfile) });
    const { queryClient, documentNavigations } = renderAt('/settings');
    await screen.findAllByText('Ada Lovelace');

    await act(() => Promise.all([sessionEnded(queryClient, 'a'), sessionEnded(queryClient, 'b')]));
    expect(documentNavigations).toEqual(['/api/auth/login?returnTo=%2Fsettings']);
  });

  it('sends the resident to sign in when a /me refetch on a signed-in page answers signed out', async () => {
    const answers = {
      '/api/auth/me': () => Response.json(user),
      '/api/v1/portal/profile': () => Response.json(fullProfile),
    };
    stubApi(answers);
    const { queryClient, documentNavigations } = renderAt('/settings');
    await screen.findAllByText('Ada Lovelace');

    answers['/api/auth/me'] = () => status(401);
    await act(() => queryClient.refetchQueries({ queryKey: currentUserQueryKey }));
    expect(documentNavigations).toEqual(['/api/auth/login?returnTo=%2Fsettings']);
  });

  it('only signs the header out on a public page', async () => {
    stubApi({ '/api/auth/me': () => Response.json(user) });
    const { queryClient, router, documentNavigations } = renderAt('/');
    await waitFor(() => expect(queryClient.getQueryData(currentUserQueryKey)).toEqual(user));

    await act(() => sessionEnded(queryClient, 'a'));
    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
    expect(documentNavigations).toEqual([]);
    expect(router.state.location.pathname).toBe('/');
  });

  it('leaves Log Out its own redirect: clearing the user by hand is not a session ending', async () => {
    stubApi({ '/api/auth/me': () => Response.json(user), '/api/v1/portal/profile': () => Response.json(fullProfile) });
    const { queryClient, documentNavigations } = renderAt('/settings');
    await screen.findAllByText('Ada Lovelace');

    act(() => {
      queryClient.setQueryData(currentUserQueryKey, null);
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(documentNavigations).toEqual([]);
  });

  describe('across tabs', () => {
    let otherTab: BroadcastChannel;
    let heard: unknown[];
    const endedElsewhere = () => {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel.postMessage has no targetOrigin: a channel only reaches its own origin.
      otherTab.postMessage({ type: 'ended' });
    };

    beforeEach(() => {
      heard = [];
      otherTab = new BroadcastChannel(SESSION_CHANNEL);
      otherTab.addEventListener('message', (event: MessageEvent<unknown>) => heard.push(event.data));
    });

    afterEach(() => {
      otherTab.close();
    });

    it('sends a resident on Settings to sign in when another tab signs out', async () => {
      stubApi({
        '/api/auth/me': () => Response.json(user),
        '/api/v1/portal/profile': () => Response.json(fullProfile),
      });
      const { queryClient, documentNavigations } = renderAt('/settings');
      await screen.findAllByText('Ada Lovelace');

      endedElsewhere();
      await waitFor(() => expect(documentNavigations).toEqual(['/api/auth/login?returnTo=%2Fsettings']));
      expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
      // Heard, not found out: this tab doesn't announce it again.
      expect(heard).toEqual([]);
    });

    it('only signs the header out on a public page when another tab signs out', async () => {
      stubApi({ '/api/auth/me': () => Response.json(user) });
      const { queryClient, documentNavigations } = renderAt('/');
      await waitFor(() => expect(queryClient.getQueryData(currentUserQueryKey)).toEqual(user));

      endedElsewhere();
      await waitFor(() => expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull());
      expect(documentNavigations).toEqual([]);
    });

    it('tells the other tabs once when its calls find the session ended', async () => {
      stubApi({
        '/api/auth/me': () => Response.json(user),
        '/api/v1/portal/profile': () => Response.json(fullProfile),
      });
      const { queryClient } = renderAt('/settings');
      await screen.findAllByText('Ada Lovelace');

      await act(() => Promise.all([sessionEnded(queryClient, 'a'), sessionEnded(queryClient, 'b')]));
      await settle();
      expect(heard).toEqual([{ type: 'ended' }]);
    });

    it('leaves a signed-out visitor alone, and a signed-out tab announces nothing', async () => {
      stubApi({ '/api/auth/me': () => status(401) });
      const { queryClient, documentNavigations } = renderAt('/');
      await waitFor(() => expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull());

      endedElsewhere();
      await act(() => sessionEnded(queryClient, 'a'));
      await settle();
      expect(documentNavigations).toEqual([]);
      expect(heard).toEqual([]);
    });
  });
});

function postRaw(channel: BroadcastChannel, payload: unknown): void {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel.postMessage has no targetOrigin.
  channel.postMessage(payload);
}

describe('session-channel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delivers renewed and ended messages between channels and stops after close', async () => {
    const onRenewed = vi.fn<(idleExpiresAt: number) => void>();
    const onEnded = vi.fn<() => void>();
    const listener = openSessionChannel({ onRenewed, onEnded });
    const sender = openSessionChannel({});

    sender.announceRenewed(1_700_000_000_000);
    announceSessionEnded();

    await vi.waitFor(() => {
      expect(onRenewed).toHaveBeenCalledTimes(1);
      expect(onRenewed).toHaveBeenCalledWith(1_700_000_000_000);
      expect(onEnded).toHaveBeenCalledTimes(1);
    });

    listener.close();
    sender.announceRenewed(1_800_000_000_000);
    announceSessionEnded();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(onRenewed).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledTimes(1);

    sender.close();
  });

  it('ignores malformed messages and handles missing optional callbacks', async () => {
    const onRenewed = vi.fn<(idleExpiresAt: number) => void>();
    const onEnded = vi.fn<() => void>();
    const listener = openSessionChannel({ onRenewed, onEnded });
    const silentListener = openSessionChannel({});
    const raw = new BroadcastChannel(SESSION_CHANNEL);

    const invalidPayloads: unknown[] = [
      null,
      undefined,
      'ended',
      123,
      { other: true },
      { type: 'unknown' },
      { type: 'renewed' },
      { type: 'renewed', idleExpiresAt: '123' },
    ];
    for (const payload of invalidPayloads) {
      postRaw(raw, payload);
    }

    // Exercise optional callback chaining (`onRenewed?.(...)` / `onEnded?.()`) when omitted.
    postRaw(raw, { type: 'renewed', idleExpiresAt: 1_900_000_000_000 });
    postRaw(raw, { type: 'ended' });

    await vi.waitFor(() => {
      expect(onRenewed).toHaveBeenCalledTimes(1);
      expect(onRenewed).toHaveBeenCalledWith(1_900_000_000_000);
      expect(onEnded).toHaveBeenCalledTimes(1);
    });

    raw.close();
    silentListener.close();
    listener.close();
  });

  it('returns no-ops when BroadcastChannel is unavailable', () => {
    vi.stubGlobal('BroadcastChannel', undefined);

    const channel = openSessionChannel({
      onRenewed: vi.fn<(idleExpiresAt: number) => void>(),
      onEnded: vi.fn<() => void>(),
    });
    expect(() => {
      channel.announceRenewed(1_700_000_000_000);
      channel.close();
      announceSessionEnded();
    }).not.toThrow();
  });
});
