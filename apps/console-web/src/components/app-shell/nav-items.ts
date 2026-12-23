import {
  faBuildingColumns,
  faCircleQuestion,
  faClockRotateLeft,
  faFileLines,
  faFlag,
  faGauge,
  faGear,
  faKey,
  faLayerGroup,
  faTableCellsLarge,
  faUsers,
  faUserShield,
  type IconDefinition,
} from '@repo/design-system/icons';

/** A Platform page or one of the pages every signed-in person has. */
export interface PageNavItem {
  readonly label: string;
  readonly to:
    | '/dashboard'
    | '/users'
    | '/workspaces'
    | '/organizations'
    | '/settings'
    | '/settings/service-accounts'
    | '/settings/feature-flags'
    | '/settings/role-history'
    | '/help';
  readonly icon: IconDefinition;
}

/** A page inside one workspace: its path names the workspace. */
export interface WorkspaceNavItem {
  readonly label: string;
  readonly to:
    | '/w/$workspaceId/overview'
    | '/w/$workspaceId/services'
    | '/w/$workspaceId/members'
    | '/w/$workspaceId/settings'
    | '/w/$workspaceId/help';
  readonly params: { readonly workspaceId: string };
  readonly icon: IconDefinition;
}

/** A console destination: one of the signed-in pages. */
export type NavItem = PageNavItem | WorkspaceNavItem;

/** A service's own page, which the pages about it are under. */
interface ServiceTarget {
  readonly label: string;
  readonly to: '/w/$workspaceId/services/$serviceId';
  readonly params: { readonly workspaceId: string; readonly serviceId: string };
}

/** Where an item goes, without its icon: all a link such as a breadcrumb's needs. */
export type NavTarget = Omit<PageNavItem, 'icon'> | Omit<WorkspaceNavItem, 'icon'> | ServiceTarget;

/**
 * A crumb a route declares above its page (`staticData.parents`). One inside a workspace names only the path: the
 * breadcrumb fills in the workspace the page is in, and the service with its name.
 */
export interface ParentCrumb {
  readonly label: string;
  readonly to: NavTarget['to'];
}

/** A page under Settings, which the Settings page lists with its description. */
export interface SettingsItem extends PageNavItem {
  readonly description: string;
}

export const PLATFORM_NAV: readonly PageNavItem[] = [
  { label: 'Dashboard', to: '/dashboard', icon: faGauge },
  { label: 'Users', to: '/users', icon: faUserShield },
  { label: 'Workspaces', to: '/workspaces', icon: faLayerGroup },
  { label: 'Organizations', to: '/organizations', icon: faBuildingColumns },
  { label: 'Settings', to: '/settings', icon: faGear },
];

/** The sidebar's Secondary navigation, at its bottom, outside a workspace. */
export const SECONDARY_NAV: readonly PageNavItem[] = [{ label: 'Get help', to: '/help', icon: faCircleQuestion }];

/** The pages under Settings: not in the sidebar, which marks Settings current on each of them. */
export const SETTINGS_NAV: readonly SettingsItem[] = [
  {
    label: 'Service Accounts',
    to: '/settings/service-accounts',
    icon: faKey,
    description: 'Register the service accounts that call the gateway, and disable or remove them.',
  },
  {
    label: 'Feature Flags',
    to: '/settings/feature-flags',
    icon: faFlag,
    description: 'Turn features on or off for the portal and the console, and set per-person overrides.',
  },
  {
    label: 'Role History',
    to: '/settings/role-history',
    icon: faClockRotateLeft,
    description: 'Every grant and revoke of a role, newest first.',
  },
];

/**
 * A workspace's navigation: Overview, Services and Members for every member, and Settings only for those who can manage
 * it. An archived workspace opened read-only has no Settings.
 */
export function workspaceNav(workspaceId: string, canManage: boolean): readonly WorkspaceNavItem[] {
  const params = { workspaceId };
  const items: WorkspaceNavItem[] = [
    { label: 'Overview', to: '/w/$workspaceId/overview', params, icon: faTableCellsLarge },
    { label: 'Services', to: '/w/$workspaceId/services', params, icon: faFileLines },
    { label: 'Members', to: '/w/$workspaceId/members', params, icon: faUsers },
  ];
  if (canManage) items.push({ label: 'Settings', to: '/w/$workspaceId/settings', params, icon: faGear });
  return items;
}

/** A workspace's Secondary navigation: help for its members, not the platform's. */
const workspaceSecondaryNav = (workspaceId: string): readonly WorkspaceNavItem[] => [
  { label: 'Get help', to: '/w/$workspaceId/help', params: { workspaceId }, icon: faCircleQuestion },
];

/**
 * Which navigation the shell shows: Platform for a platform admin outside `/w/`, a workspace's pages inside
 * one, and none while `console/me/workspaces` hasn't answered or for staff outside a workspace.
 */
export type NavMode =
  | { readonly mode: 'platform' }
  | { readonly mode: 'workspace'; readonly workspaceId: string; readonly canManage: boolean }
  | { readonly mode: 'none' };

export interface ShellNav {
  /** The Main navigation's heading: "Platform" or "Workspace"; none when there is no Main navigation. */
  readonly mainLabel: 'Platform' | 'Workspace' | null;
  readonly main: readonly NavItem[];
  /** The navigation at the sidebar's bottom: Get help, the platform's or the workspace's. */
  readonly secondary: readonly NavItem[];
  /** What the command palette searches: the sidebar's destinations, plus the Settings pages in Platform mode. */
  readonly palette: readonly NavItem[];
}

export function navFor(state: NavMode): ShellNav {
  if (state.mode === 'platform') {
    return {
      mainLabel: 'Platform',
      main: PLATFORM_NAV,
      secondary: SECONDARY_NAV,
      palette: [...PLATFORM_NAV, ...SECONDARY_NAV, ...SETTINGS_NAV],
    };
  }
  if (state.mode === 'workspace') {
    const main = workspaceNav(state.workspaceId, state.canManage);
    const secondary = workspaceSecondaryNav(state.workspaceId);
    return { mainLabel: 'Workspace', main, secondary, palette: [...main, ...secondary] };
  }
  return { mainLabel: null, main: [], secondary: SECONDARY_NAV, palette: SECONDARY_NAV };
}

/** The item's path with its workspace filled in: unique among the items shown, so it keys lists and the palette. */
export function hrefOf(item: NavTarget): string {
  if (!('params' in item)) return item.to;
  const path = item.to.replace('$workspaceId', item.params.workspaceId);
  return 'serviceId' in item.params ? path.replace('$serviceId', item.params.serviceId) : path;
}

const isWorkspacePath = (to: Exclude<NavTarget['to'], ServiceTarget['to']>): to is WorkspaceNavItem['to'] =>
  to.startsWith('/w/$workspaceId/');

/** The page a declared parent crumb is on, as far as its address says. */
interface CrumbParams {
  readonly workspaceId?: string;
  readonly serviceId?: string;
}

/** Where a declared parent crumb goes; null for one inside a workspace on a page that is in none. */
export function parentTarget({ label, to }: ParentCrumb, { workspaceId, serviceId }: CrumbParams): NavTarget | null {
  if (to === '/w/$workspaceId/services/$serviceId') {
    return workspaceId && serviceId ? { label, to, params: { workspaceId, serviceId } } : null;
  }
  if (!isWorkspacePath(to)) return { label, to };
  return workspaceId === undefined ? null : { label, to, params: { workspaceId } };
}
