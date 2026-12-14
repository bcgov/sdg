import { SdgFooter } from '@repo/shared-ui/footer/react';
import { Outlet } from '@tanstack/react-router';

import { useSessionEndedRedirect } from '../../auth/use-session-ended-redirect';
import { Devtools } from '../devtools';
import { SessionTimeoutDialog } from '../session-timeout-dialog';
import { SiteHeader } from '../site-header';
import { SiteFooterLinks } from './site-footer-links';
import { useRestoreScrollAfterFooter } from './use-restore-scroll-after-footer';

import styles from './root-layout.module.css';

export function RootLayout() {
  useSessionEndedRedirect();
  useRestoreScrollAfterFooter();
  return (
    <>
      <div className={styles.layout}>
        {/* The shared header has no skip link, so the app keeps its own, first in the tab order. */}
        <a className={styles.skipLink} href="#main-content">
          Skip to main content
        </a>
        <SiteHeader />
        <main id="main-content" className={styles.main} tabIndex={-1}>
          <div className={styles.container}>
            <Outlet />
          </div>
        </main>
        <SdgFooter>
          <SiteFooterLinks />
        </SdgFooter>
      </div>
      <SessionTimeoutDialog />
      <Devtools />
    </>
  );
}
