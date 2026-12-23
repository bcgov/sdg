import { screen, waitFor } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { SIDEBAR_ID } from '../components/app-shell/sidebar';
import { fakeConsoleApi, type FakeConsoleApi } from './fake-console-api';
import { stubViewport } from './match-media';
import { renderAt } from './render';

/** Renders a signed-in page and waits for the shell's sidebar: wide, or the icon rail after `stubViewport('medium')`. */
export async function renderShell(path: string, consoleApi: FakeConsoleApi = fakeConsoleApi()) {
  const rendered = renderAt(path);
  const sidebar = await waitFor(() => {
    const element = document.getElementById(SIDEBAR_ID);
    if (!element) throw new Error('the shell has no sidebar');
    return element;
  });
  return { ...rendered, consoleApi, sidebar };
}

/** Renders a signed-in page on a narrow screen (below 768px) and waits for the menu button that opens the panel. */
export async function renderMobileShell(path: string, consoleApi: FakeConsoleApi = fakeConsoleApi()) {
  const viewport = stubViewport('narrow');
  const rendered = renderAt(path);
  const menuButton = await screen.findByRole('button', { name: 'Open navigation' });
  return { ...rendered, consoleApi, viewport, menuButton };
}

type User = ReturnType<typeof userEvent.setup>;

/** Presses Tab until the element has focus, at most `pressesLeft` times. */
async function pressTabUntil(user: User, element: HTMLElement, pressesLeft: number): Promise<void> {
  if (document.activeElement === element || pressesLeft === 0) return;
  await user.tab();
  return pressTabUntil(user, element, pressesLeft - 1);
}

/** Tabs to an element, so react-aria sees keyboard focus (tooltips open only on visible focus). */
export async function tabTo(user: User, element: HTMLElement): Promise<void> {
  await pressTabUntil(user, element, 20);
  expect(element).toHaveFocus();
}
