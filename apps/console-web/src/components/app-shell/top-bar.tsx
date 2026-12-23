import { Button } from '@repo/design-system/components/button';
import { faBars, FontAwesomeIcon } from '@repo/design-system/icons';
import { useCallback } from 'react';

import { Breadcrumb } from './breadcrumb';
import { SIDEBAR_ID } from './sidebar';
import { useSidebar } from './sidebar-context';

import styles from './top-bar.module.css';

/** The menu button's id: the shell moves focus to it before opening the palette from the mobile panel (KTD7). */
export const MENU_BUTTON_ID = 'navigation-menu-button';

/** Opens the mobile panel (R13). The panel is in the page only while open, so only then does the button name it. */
function MenuButton() {
  const { mobileOpen, setMobileOpen } = useSidebar();
  const open = useCallback(() => setMobileOpen(true), [setMobileOpen]);
  return (
    <Button
      id={MENU_BUTTON_ID}
      variant="tertiary"
      size="small"
      isIconButton
      aria-label="Open navigation"
      aria-expanded={mobileOpen}
      aria-controls={mobileOpen ? SIDEBAR_ID : undefined}
      onPress={open}
    >
      <FontAwesomeIcon icon={faBars} />
    </Button>
  );
}

/** The main area's top bar (R6): the breadcrumb, after the menu button when the sidebar is the mobile panel. */
export function TopBar() {
  const { isMobile } = useSidebar();
  return (
    <header className={styles.topBar}>
      {isMobile ? <MenuButton /> : null}
      <Breadcrumb />
    </header>
  );
}
