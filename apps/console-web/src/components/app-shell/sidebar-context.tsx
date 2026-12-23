import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/** Below 768px the sidebar is the slide-over panel: the same breakpoint as the portal header's narrow layout. */
export const MOBILE_QUERY = '(max-width: 767.98px)';

/** From 1024px the sidebar is full width; between the two it is the icon rail. */
export const WIDE_QUERY = '(min-width: 1024px)';

interface SidebarState {
  /** The sidebar shows its labels: full width on a wide screen and in the mobile panel, not on the icon rail. */
  readonly expanded: boolean;
  /** The screen is narrower than 768px, so the sidebar is the mobile panel. */
  readonly isMobile: boolean;
  /** The mobile panel is open; always false on a wider screen. */
  readonly mobileOpen: boolean;
  readonly setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarState | null>(null);

/** Whether the query matches; `onCross`, which must be stable, runs whenever that changes. */
function useMediaQuery(query: string, onCross?: () => void): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
      onCross?.();
    };
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query, onCross]);
  return matches;
}

/** The app shell's sidebar state (KTD6). The screen's width alone decides between full width, icon rail and panel. */
export function SidebarProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [mobileOpen, setMobileOpen] = useState(false);
  // Widening closes the panel, so it doesn't linger over the sidebar or reappear on the next narrowing.
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const isMobile = useMediaQuery(MOBILE_QUERY, closeMobile);
  const isWide = useMediaQuery(WIDE_QUERY);
  const expanded = isWide || isMobile;
  const value = useMemo(() => ({ expanded, isMobile, mobileOpen, setMobileOpen }), [expanded, isMobile, mobileOpen]);
  return <SidebarContext value={value}>{children}</SidebarContext>;
}

/**
 * Where the sidebar's own popovers (the workspace switcher) portal to: inside the mobile panel's dialog while the panel
 * holds the sidebar, so the panel's focus containment and hide-outside, from bcgov's react-aria copy, count the popover
 * as inside it; undefined, the document body.
 */
const OverlayContainerContext = createContext<Element | undefined>(undefined);

export function OverlayContainerProvider({
  container,
  children,
}: Readonly<{ container: Element | undefined; children: ReactNode }>) {
  return <OverlayContainerContext value={container}>{children}</OverlayContainerContext>;
}

export function useOverlayContainer(): Element | undefined {
  return useContext(OverlayContainerContext);
}

export function useSidebar(): SidebarState {
  const state = useContext(SidebarContext);
  if (!state) throw new Error('useSidebar must be used inside SidebarProvider');
  return state;
}
