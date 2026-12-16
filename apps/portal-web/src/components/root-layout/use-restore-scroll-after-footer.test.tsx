import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useRestoreScrollAfterFooter } from './use-restore-scroll-after-footer';

const routerHook = vi.hoisted(
  (): {
    saved?: { scrollX: number; scrollY: number };
    useElementScrollRestoration: typeof import('@tanstack/react-router').useElementScrollRestoration;
  } => {
    const state: {
      saved?: { scrollX: number; scrollY: number };
      useElementScrollRestoration: typeof import('@tanstack/react-router').useElementScrollRestoration;
    } = {
      useElementScrollRestoration: (options) => {
        options.getElement?.();
        return state.saved;
      },
    };
    return state;
  },
);

vi.mock(import('@tanstack/react-router'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useElementScrollRestoration: routerHook.useElementScrollRestoration };
});

function Probe() {
  useRestoreScrollAfterFooter();
  return null;
}

describe('useRestoreScrollAfterFooter', () => {
  beforeEach(() => {
    routerHook.saved = undefined;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does nothing when saved scrollY is missing, non-positive, or sdg-footer is already defined', () => {
    const whenDefined = vi.spyOn(customElements, 'whenDefined');
    const getSpy = vi.spyOn(customElements, 'get').mockReturnValue(undefined);

    const { rerender } = render(<Probe />);
    expect(whenDefined).not.toHaveBeenCalled();

    routerHook.saved = { scrollX: 0, scrollY: 0 };
    rerender(<Probe />);
    expect(whenDefined).not.toHaveBeenCalled();

    routerHook.saved = { scrollX: 0, scrollY: 400 };
    getSpy.mockReturnValue(class extends HTMLElement {});
    rerender(<Probe />);
    expect(whenDefined).not.toHaveBeenCalled();
  });

  it('restores scrollY after sdg-footer is defined and animation frame fires when scrollY < target', async () => {
    routerHook.saved = { scrollX: 0, scrollY: 500 };
    vi.spyOn(customElements, 'get').mockReturnValue(undefined);
    const defined = Promise.withResolvers<CustomElementConstructor>();
    vi.spyOn(customElements, 'whenDefined').mockReturnValue(defined.promise);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
    Object.defineProperty(window, 'scrollX', { configurable: true, value: 10 });

    render(<Probe />);
    defined.resolve(class extends HTMLElement {});
    await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 500, left: 10 }));
  });

  it('does not scroll if window.scrollY already reached target or user scrolled before restore', async () => {
    routerHook.saved = { scrollX: 0, scrollY: 300 };
    vi.spyOn(customElements, 'get').mockReturnValue(undefined);
    const firstDefined = Promise.withResolvers<CustomElementConstructor>();
    const secondDefined = Promise.withResolvers<CustomElementConstructor>();
    vi.spyOn(customElements, 'whenDefined')
      .mockReturnValueOnce(firstDefined.promise)
      .mockReturnValueOnce(secondDefined.promise);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 });
    const { unmount } = render(<Probe />);
    firstDefined.resolve(class extends HTMLElement {});
    await Promise.resolve();
    await Promise.resolve();
    expect(scrollTo).not.toHaveBeenCalled();
    unmount();

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    render(<Probe />);
    window.dispatchEvent(new Event('wheel'));
    secondDefined.resolve(class extends HTMLElement {});
    await Promise.resolve();
    await Promise.resolve();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
