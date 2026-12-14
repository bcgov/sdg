/** @jsxImportSource react */
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import { DEFAULT_LOADER_CONFIG_URL, loadSharedUi } from '../../react/load-script.js';
import { HEADER_EVENTS, type HeaderEventName } from '../contract.js';
import type { SdgHomeEvent, SdgLoginEvent, SdgLogoutEvent, SdgSettingsEvent } from '../types.js';
import type { SdgHeaderIntrinsicProps } from './jsx.js';

export interface SdgHeaderProps {
  siteTitle?: string;
  /** The signed-in user's name; leave undefined when signed out or still checking the session. */
  userName?: string;
  loginHref?: string;
  /** Full-width contents instead of the responsive max-width container. */
  fluid?: boolean;
  /** Called on a plain Log In click; call `event.preventDefault()` to handle sign-in instead of following the link. */
  onLogin?: (event: SdgLoginEvent) => void;
  /**
   * Called on a plain Settings click (a link to SDG's `/settings`); on SDG, call `event.preventDefault()` and route
   * there client-side instead of following the link.
   */
  onSettings?: (event: SdgSettingsEvent) => void;
  /**
   * Called on a plain click on the logo and brand (a link to SDG's home page); on SDG, call `event.preventDefault()`
   * and route there client-side instead of following the link.
   */
  onHome?: (event: SdgHomeEvent) => void;
  /** Called on Log Out. Required in practice for signed-in visitors: the header does not sign anyone out itself. */
  onLogout?: (event: SdgLogoutEvent) => void;
  /**
   * The `{ src, integrity }` of the SRI-pinned shared-ui loader. Defaults to the edge's same-origin
   * `/shared-ui/v1/loader.json`.
   */
  configUrl?: string;
  className?: string;
  /** Nav items: the app's own links (`slot="nav"`), with `aria-current="page"` on the current one. */
  children?: ReactNode;
}

// Listeners via addEventListener: React 19's on* props on custom elements are case-sensitive event names.
function useHeaderEvent<K extends HeaderEventName>(
  ref: RefObject<HTMLElement | null>,
  type: K,
  handler: ((event: HTMLElementEventMap[K]) => void) | undefined,
): void {
  useEffect(() => {
    const element = ref.current;
    if (element && handler) element.addEventListener(type, handler);
    return () => {
      if (element && handler) element.removeEventListener(type, handler);
    };
  }, [ref, type, handler]);
}

/** Renders `<sdg-header>` and loads it through the SRI-pinned loader when the page has not. Holds no header behavior. */
export function SdgHeader({
  siteTitle,
  userName,
  loginHref,
  fluid = false,
  onLogin,
  onSettings,
  onHome,
  onLogout,
  configUrl = DEFAULT_LOADER_CONFIG_URL,
  className,
  children,
}: Readonly<SdgHeaderProps>): ReactNode {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    // The loader logs a failure with context; there is nothing else to do, since the page shows no header.
    loadSharedUi(configUrl).catch(() => undefined);
  }, [configUrl]);

  useHeaderEvent(ref, HEADER_EVENTS.login, onLogin);
  useHeaderEvent(ref, HEADER_EVENTS.settings, onSettings);
  useHeaderEvent(ref, HEADER_EVENTS.home, onHome);
  useHeaderEvent(ref, HEADER_EVENTS.logout, onLogout);

  // Typed through jsx.ts, which also declares <sdg-header> in React's JSX. undefined leaves an attribute off.
  const attributes: SdgHeaderIntrinsicProps = {
    className,
    'site-title': siteTitle,
    'user-name': userName,
    'login-href': loginHref,
    fluid: fluid ? '' : undefined,
  };

  return (
    <sdg-header ref={ref} {...attributes}>
      {children}
    </sdg-header>
  );
}
