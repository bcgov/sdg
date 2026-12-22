import { Button } from '@repo/design-system/components/button';
import { faMagnifyingGlass, FontAwesomeIcon } from '@repo/design-system/icons';
import type { ReactNode } from 'react';

import { SECONDARY_NAV } from './nav-items';
import { useSidebar } from './sidebar-context';
import { RailTooltip, SidebarNav } from './sidebar-nav';
import { useShellState } from './use-shell-state';
import { WorkspaceSwitcher } from './workspace-switcher';

import styles from './sidebar.module.css';

/** The sidebar element's id, which the top-bar toggle names in `aria-controls`; only one sidebar renders at a time. */
export const SIDEBAR_ID = 'app-sidebar';

/** The command palette's shortcut as the platform writes it (R8). */
const SEARCH_HINT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

function SearchButton({ onPress }: Readonly<{ onPress: (() => void) | undefined }>) {
  const { expanded } = useSidebar();
  return (
    <div className={styles.search}>
      <RailTooltip label="Search">
        <Button variant="tertiary" onPress={onPress}>
          <FontAwesomeIcon icon={faMagnifyingGlass} className={styles.icon} />
          <span className={styles.label}>Search</span>
          {expanded ? (
            <kbd className={styles.hint} aria-hidden="true">
              {SEARCH_HINT}
            </kbd>
          ) : null}
        </Button>
      </RailTooltip>
    </div>
  );
}

interface SidebarProps {
  /** Opens the command palette from the Search button. */
  readonly onSearch?: () => void;
  /** The account button, at the very bottom of the sidebar (R11). */
  readonly account?: ReactNode;
}

/**
 * The sidebar (R6–R10, R12, R23–R25): the workspace switcher, Search, the Main nav for the current mode, then the
 * Secondary nav and the account button at the bottom. Expanded or collapsed to an icon rail is `data-state`, and
 * Platform or a workspace is `data-mode` (navy in Platform, R24), both styled by the CSS modules (KTD6). The Main nav
 * waits for `console/me/workspaces` (KTD20). Wide, it sits beside the main area; narrow, the mobile panel holds it,
 * always expanded (R13).
 */
export function Sidebar({ onSearch, account }: SidebarProps) {
  const { expanded } = useSidebar();
  const shell = useShellState();
  const nav = shell.status === 'ready' ? shell.nav : null;
  const mode = shell.status === 'ready' ? shell.mode.mode : 'none';
  return (
    <div id={SIDEBAR_ID} className={styles.sidebar} data-state={expanded ? 'expanded' : 'collapsed'} data-mode={mode}>
      <WorkspaceSwitcher />
      <SearchButton onPress={onSearch} />
      {nav?.mainLabel ? <SidebarNav label="Main" heading={nav.mainLabel} items={nav.main} /> : null}
      <div className={styles.bottom}>
        <SidebarNav label="Secondary" items={SECONDARY_NAV} />
        {account}
      </div>
    </div>
  );
}
