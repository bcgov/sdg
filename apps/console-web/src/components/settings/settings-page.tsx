import { Card } from '@repo/design-system/components/card';
import { FontAwesomeIcon } from '@repo/design-system/icons';

import { SETTINGS_NAV } from '../app-shell/nav-items';
import { Link } from '../link';

import styles from './settings-page.module.css';

// Built once: the pages under Settings never change, so neither do their cards' icon and link elements.
const CARDS = SETTINGS_NAV.map((item) => ({
  item,
  iconElement: <FontAwesomeIcon icon={item.icon} />,
  linkElement: <Link to={item.to} />,
}));

/** The Settings page: a linked card per page under Settings, each saying what the page is for. */
export function SettingsPage() {
  return (
    <ul className={styles.list}>
      {CARDS.map(({ item, iconElement, linkElement }) => (
        <li key={item.to}>
          <Card
            column
            title={item.label}
            titleElement="h2"
            description={item.description}
            icon={iconElement}
            linkElement={linkElement}
          />
        </li>
      ))}
    </ul>
  );
}
