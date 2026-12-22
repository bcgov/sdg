import {
  faCircleQuestion,
  faClockRotateLeft,
  faFlag,
  faGauge,
  faGear,
  faKey,
  faUserShield,
  type IconDefinition,
} from '@repo/design-system/icons';

/** A console destination: one of the signed-in pages. */
export interface NavItem {
  readonly label: string;
  readonly to:
    | '/'
    | '/users'
    | '/settings'
    | '/settings/service-accounts'
    | '/settings/feature-flags'
    | '/settings/role-history'
    | '/help';
  readonly icon: IconDefinition;
}

/** A page under Settings, which the Settings page lists with its description. */
export interface SettingsItem extends NavItem {
  readonly description: string;
}

/** The sidebar's Main navigation (R9). */
export const MAIN_NAV: readonly NavItem[] = [
  { label: 'Dashboard', to: '/', icon: faGauge },
  { label: 'Users', to: '/users', icon: faUserShield },
];

/** The sidebar's Secondary navigation, at its bottom (R10). */
export const SECONDARY_NAV: readonly NavItem[] = [
  { label: 'Settings', to: '/settings', icon: faGear },
  { label: 'Get help', to: '/help', icon: faCircleQuestion },
];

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

/** Every destination: what the command palette searches (R14). */
export const ALL_NAV: readonly NavItem[] = [...MAIN_NAV, ...SECONDARY_NAV, ...SETTINGS_NAV];
