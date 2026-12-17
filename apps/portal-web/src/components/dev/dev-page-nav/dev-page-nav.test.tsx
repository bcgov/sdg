import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DevPageNav } from '.';

const items = [
  { id: 'usage', title: 'Usage' },
  { id: 'api', title: 'API' },
] as const;

const missingNavItems = [{ id: 'missing', title: 'Missing' }];
const sectionNavItems = [
  { id: 'sec-1', title: 'First' },
  { id: 'sec-2', title: 'Second' },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DevPageNav', () => {
  it('links to each section by its id and marks the first as current before any scrolling', () => {
    render(<DevPageNav items={items} />);

    const nav = screen.getByRole('navigation', { name: 'On this page' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Usage', '#usage'],
      ['API', '#api'],
    ]);
    expect(links[0]).toHaveAttribute('aria-current', 'location');
    expect(links[1]).not.toHaveAttribute('aria-current');
  });

  it('tracks the active section with IntersectionObserver and handles missing headings', () => {
    let trigger: (() => void) | undefined;
    const observe = vi.fn<(target: Element) => void>();
    const disconnect = vi.fn<() => void>();

    class FakeIntersectionObserver {
      constructor(callback: () => void) {
        trigger = callback;
      }
      observe = observe;
      disconnect = disconnect;
    }

    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

    // No matching heading elements in the DOM -> exits before creating an observer.
    const empty = render(<DevPageNav items={missingNavItems} />);
    expect(observe).not.toHaveBeenCalled();
    empty.unmount();

    const { unmount } = render(
      <>
        <DevPageNav items={sectionNavItems} />
        <h2 id="sec-1">First</h2>
        <h2 id="sec-2">Second</h2>
      </>,
    );

    expect(observe).toHaveBeenCalledTimes(2);
    const h1 = document.getElementById('sec-1')!;
    const h2 = document.getElementById('sec-2')!;
    const line = window.innerHeight / 2;

    // Both headings above the viewport midpoint -> picks the lowest one (sec-2).
    vi.spyOn(h1, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, line - 100, 100, 20));
    vi.spyOn(h2, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, line - 10, 100, 20));
    act(() => {
      trigger?.();
    });
    expect(screen.getByRole('link', { name: 'Second' })).toHaveAttribute('aria-current', 'location');

    // All headings below the midpoint -> falls back to the first heading (sec-1).
    vi.spyOn(h1, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, line + 50, 100, 20));
    vi.spyOn(h2, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, line + 150, 100, 20));
    act(() => {
      trigger?.();
    });
    expect(screen.getByRole('link', { name: 'First' })).toHaveAttribute('aria-current', 'location');

    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
