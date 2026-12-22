import { NavLink } from '@repo/design-system/components/nav-link';
import { Tooltip, TooltipTrigger } from '@repo/design-system/components/tooltip';
import { FontAwesomeIcon } from '@repo/design-system/icons';
import { createLink } from '@tanstack/react-router';
import type { ReactElement } from 'react';

import { hrefOf, type NavItem } from './nav-items';
import { useSidebar } from './sidebar-context';

import styles from './sidebar.module.css';

/** The design-system NavLink with client-side navigation and `aria-current="page"` on the current page (KTD8). */
export const SidebarLink = createLink(NavLink);

interface RailTooltipProps {
  readonly label: string;
  /** A bcgov Button or NavLink: TooltipTrigger needs a trigger from the same react-aria copy (KTD1). */
  readonly children: ReactElement;
}

/** Labels an icon-only sidebar control with a tooltip, only while the sidebar is the icon rail (R12, KTD6). */
export function RailTooltip({ label, children }: RailTooltipProps) {
  const { expanded } = useSidebar();
  return (
    <TooltipTrigger isDisabled={expanded}>
      {children}
      <Tooltip placement="right">{label}</Tooltip>
    </TooltipTrigger>
  );
}

/** Platform pages take no path params; one shared object keeps the link's props stable. */
const NO_PARAMS = {};

function SidebarNavItem({ item }: Readonly<{ item: NavItem }>) {
  return (
    <li>
      <RailTooltip label={item.label}>
        <SidebarLink to={item.to} params={'params' in item ? item.params : NO_PARAMS} className={styles.item}>
          <FontAwesomeIcon icon={item.icon} className={styles.icon} />
          <span className={styles.label}>{item.label}</span>
        </SidebarLink>
      </RailTooltip>
    </li>
  );
}

interface SidebarNavProps {
  /** The navigation landmark's name, e.g. "Main". */
  readonly label: string;
  /** A visible section label above the items, e.g. "Platform" (R24); hidden on the icon rail. */
  readonly heading?: string;
  readonly items: readonly NavItem[];
}

/** A labelled navigation landmark listing sidebar destinations (R9, R10, R18). */
export function SidebarNav({ label, heading, items }: SidebarNavProps) {
  return (
    <nav aria-label={label} className={styles.nav}>
      {heading ? (
        <p className={`${styles.heading} ${styles.label}`} aria-hidden="true">
          {heading}
        </p>
      ) : null}
      <ul className={styles.list}>
        {items.map((item) => (
          <SidebarNavItem key={hrefOf(item)} item={item} />
        ))}
      </ul>
    </nav>
  );
}
