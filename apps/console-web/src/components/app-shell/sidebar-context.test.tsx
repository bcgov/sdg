import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { stubViewport } from '../../test-support/match-media';
import { SidebarProvider, useSidebar } from './sidebar-context';

const renderSidebar = () => renderHook(() => useSidebar(), { wrapper: SidebarProvider });

describe('sidebar state, from the screen width alone (KTD6)', () => {
  it.each([
    ['wide', { expanded: true, isMobile: false }],
    ['medium', { expanded: false, isMobile: false }],
    ['narrow', { expanded: true, isMobile: true }],
  ] as const)('on a %s screen is %o', (width, state) => {
    stubViewport(width);
    expect(renderSidebar().result.current).toMatchObject({ ...state, mobileOpen: false });
  });

  it('follows a resize through all three layouts', () => {
    const viewport = stubViewport('wide');
    const { result } = renderSidebar();
    viewport.set('medium');
    expect(result.current).toMatchObject({ expanded: false, isMobile: false });
    viewport.set('narrow');
    expect(result.current).toMatchObject({ expanded: true, isMobile: true });
    viewport.set('wide');
    expect(result.current).toMatchObject({ expanded: true, isMobile: false });
  });

  it('closes the open panel when the screen widens, and keeps it closed on the next narrowing', () => {
    const viewport = stubViewport('narrow');
    const { result } = renderSidebar();
    act(() => result.current.setMobileOpen(true));
    expect(result.current.mobileOpen).toBe(true);
    viewport.set('medium');
    expect(result.current.mobileOpen).toBe(false);
    viewport.set('narrow');
    expect(result.current.mobileOpen).toBe(false);
  });

  it('throws when useSidebar is called outside SidebarProvider', () => {
    expect(() => renderHook(() => useSidebar())).toThrow('useSidebar must be used inside SidebarProvider');
  });
});
