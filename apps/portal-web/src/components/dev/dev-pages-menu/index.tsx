import { Button } from '@repo/design-system/components/button';
import { Menu, MenuItem, MenuTrigger, SubmenuTrigger, type MenuProps } from '@repo/design-system/components/menu';
import { FontAwesomeIcon, faChevronDown } from '@repo/design-system/icons';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, type JSX } from 'react';

import { DEV_PAGE_GROUPS, DEV_PAGES, type DevPagePath } from '../dev-pages';

/** react-aria's item key, from the menu's own props so this app needn't import react-aria. */
type Key = Parameters<NonNullable<MenuProps['onAction']>>[0];

const overview = '/dev';

/** One submenu per group, in the /dev index's order, each listing its pages alphabetically by title. */
const menuGroups = DEV_PAGE_GROUPS.filter(({ pages }) => pages.length > 0).map(({ id, title, pages }) => ({
  id,
  title,
  pages: pages.toSorted((a, b) => a.title.localeCompare(b.title)),
}));

function isDevPath(key: Key): key is DevPagePath | typeof overview {
  return key === overview || DEV_PAGES.some((page) => page.to === key);
}

/** A menu of every dev page, grouped as on the index, for moving between them without going back to it. */
export function DevPagesMenu(): JSX.Element {
  const navigate = useNavigate();
  const open = useCallback(
    (key: Key) => {
      if (isDevPath(key)) void navigate({ to: key });
    },
    [navigate],
  );

  return (
    <MenuTrigger>
      <Button variant="secondary" size="small">
        Dev pages
        <FontAwesomeIcon icon={faChevronDown} />
      </Button>
      <Menu aria-label="Dev pages" placement="bottom end" onAction={open}>
        <MenuItem id={overview} label="All dev pages" />
        {menuGroups.map((group) => (
          <SubmenuTrigger key={group.id}>
            <MenuItem id={group.id} label={group.title} />
            <Menu aria-label={group.title} placement="start top" onAction={open}>
              {group.pages.map((page) => (
                <MenuItem key={page.to} id={page.to} label={page.title} />
              ))}
            </Menu>
          </SubmenuTrigger>
        ))}
      </Menu>
    </MenuTrigger>
  );
}
