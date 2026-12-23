import type { RegisteredRouter } from '@tanstack/react-router';

/** Every route path under `/dev/` but the index, so a page entry can't point at a route that doesn't exist. */
export type DevPagePath = Exclude<Extract<keyof RegisteredRouter['routesByPath'], `/dev/${string}`>, '/dev/'>;

export interface DevPage {
  to: DevPagePath;
  title: string;
  /**
   * `foundation` is guidance that isn't one component (such as icons); `extended` wraps a BCDS component with added
   * behaviour; `custom` isn't in BCDS at all; `bcds` is a BCDS component used as is, whose page holds this project's
   * guidance for it; `pattern` is a whole page or flow built from the components, as a starting point to copy.
   */
  kind: 'foundation' | 'extended' | 'custom' | 'bcds' | 'pattern';
  /** `placeholder` pages are listed as "work in progress": still being written, or only planned. */
  status: 'ready' | 'placeholder';
  /** One line on what the component is, shown on its page and the /dev index. */
  description: string;
  /**
   * The design-system subpath the component (or, for a foundation, its module) is imported from. A component still in
   * portal-web, not yet in the design system, gives its path relative to another component's folder. A pattern has none.
   */
  importPath?:
    | `@repo/design-system/components/${string}`
    | '@repo/design-system/icons'
    | '@repo/design-system/styles.css'
    | `../${string}`;
  /** The names to import, as written in the usage snippet. Empty for a stylesheet, which is imported for its effect. */
  importNames?: string;
  /** The designers' page for the component in Figma, linked from the page's header. */
  figmaUrl?: string;
}

/** The slug after `/dev/`, which is also the component's design-system subpath. */
type DevPageSlug = DevPagePath extends `/dev/${infer Slug}` ? Slug : never;

const COMPONENTS_PATH = '@repo/design-system/components';

/** A custom component whose page is still a placeholder: its route and import path both come from `slug`. */
function placeholder(slug: DevPageSlug, title: string, description: string, importNames: string): DevPage {
  return {
    to: `/dev/${slug}`,
    title,
    kind: 'custom',
    status: 'placeholder',
    description,
    importPath: `${COMPONENTS_PATH}/${slug}`,
    importNames,
  };
}

/**
 * The /dev pages, one per design-system component that isn't used as BCDS ships it. The index page, the pages menu
 * and the route tests all read this list: add an entry here when adding a page.
 */
export const DEV_PAGES: readonly DevPage[] = [
  {
    to: '/dev/button',
    title: 'Button',
    kind: 'bcds',
    status: 'ready',
    description: 'The BCDS button, as it ships: which variants and sizes to use, and when to use a link instead.',
    importPath: `${COMPONENTS_PATH}/button`,
    importNames: 'Button',
  },
  {
    to: '/dev/link',
    title: 'Link',
    kind: 'extended',
    status: 'ready',
    description: "The BCDS link, without the underline when it's styled as a button.",
    importPath: `${COMPONENTS_PATH}/link`,
    importNames: 'Link',
  },
  placeholder('avatar', 'Avatar', "A person's photo, or their initials when there's no photo.", 'Avatar, getInitials'),
  {
    to: '/dev/card',
    title: 'Card',
    kind: 'custom',
    status: 'ready',
    description: 'A bordered container for a titled item, optionally linked.',
    importPath: `${COMPONENTS_PATH}/card`,
    importNames: 'Card',
    figmaUrl: 'https://www.figma.com/design/B9J5Y00FIWf4zRIS5ObTnR/SDG-Custom-Components?node-id=407-840&m=dev',
  },
  {
    to: '/dev/data-table',
    title: 'Data table',
    kind: 'custom',
    status: 'ready',
    description: 'A sortable, paged table whose sort and page live in the URL.',
    importPath: `${COMPONENTS_PATH}/data-table`,
    importNames: 'DataTable, dataTableColumnHelper, readTableState',
  },
  {
    to: '/dev/colour',
    title: 'Colour',
    kind: 'foundation',
    status: 'placeholder',
    description: 'The BC colour tokens for text, surfaces, borders and messages, with their contrast.',
    importPath: '@repo/design-system/styles.css',
    importNames: '',
  },
  {
    to: '/dev/typography',
    title: 'Typography',
    kind: 'foundation',
    status: 'placeholder',
    description: 'BC Sans and the type scale: headings, body text and labels.',
    importPath: '@repo/design-system/styles.css',
    importNames: '',
  },
  {
    to: '/dev/icon',
    title: 'Icons',
    kind: 'foundation',
    status: 'ready',
    description: 'Font Awesome icons in buttons, links, tags, fields and running text.',
    importPath: '@repo/design-system/icons',
    importNames: 'FontAwesomeIcon',
  },
  {
    to: '/dev/layout',
    title: 'Layout and breakpoints',
    kind: 'foundation',
    status: 'ready',
    description: 'Spacing, borders, page width and breakpoints, from the BC design tokens.',
    importPath: '@repo/design-system/styles.css',
    importNames: '',
  },
  {
    to: '/dev/badge',
    title: 'Badge',
    kind: 'custom',
    status: 'ready',
    description: 'An icon or logo in a 40px space, optionally on a coloured circle.',
    importPath: `${COMPONENTS_PATH}/badge`,
    importNames: 'Badge',
  },
  placeholder('details', 'Details', 'A description list laid out as label, value and extra columns.', 'Details'),
  placeholder('nav-link', 'Nav link', 'A navigation item: plain text that underlines on hover.', 'NavLink'),
  {
    to: '/dev/section',
    title: 'Section',
    kind: 'custom',
    status: 'ready',
    description: 'A page section with an optional title and description above its content.',
    importPath: `${COMPONENTS_PATH}/section`,
    importNames: 'Section',
  },
  {
    to: '/dev/pagination',
    title: 'Pagination (standalone)',
    kind: 'custom',
    status: 'ready',
    description:
      'Previous, numbered pages, Next and a results count, for a list that isn’t a table, such as the services cards. In portal-web only, and not wired up yet.',
    importPath: '../services-page/pagination',
    importNames: 'ServicesPagination',
  },
  {
    to: '/dev/supplementary-block',
    title: 'Supplementary block',
    kind: 'custom',
    status: 'ready',
    description:
      'A bordered panel with a coloured title bar, for help and contact details beside a page’s main content. In portal-web only, not yet in the design system.',
    importPath: '../supplementary-block',
    importNames: 'SupplementaryBlock',
  },
  {
    to: '/dev/text-field',
    title: 'Text field',
    kind: 'extended',
    status: 'ready',
    description: 'The BCDS text field with added xsmall and large sizes.',
    importPath: `${COMPONENTS_PATH}/text-field`,
    importNames: 'TextField',
    figmaUrl: 'https://www.figma.com/design/B9J5Y00FIWf4zRIS5ObTnR/SDG-Custom-Components?node-id=13-2953&m=dev',
  },
  {
    ...placeholder('tabs', 'Tabs', 'A row of tabs, each switching to its own panel.', 'Tab, TabList, TabPanel, Tabs'),
    figmaUrl: 'https://www.figma.com/design/B9J5Y00FIWf4zRIS5ObTnR/SDG-Custom-Components?node-id=232-7212&m=dev',
  },
  {
    to: '/dev/dialog',
    title: 'Dialog',
    kind: 'bcds',
    status: 'placeholder',
    description: 'A modal dialog: a focused task or question over the page.',
    importPath: `${COMPONENTS_PATH}/dialog`,
    importNames: 'Dialog, DialogTrigger',
  },
  {
    to: '/dev/radio',
    title: 'Radio',
    kind: 'bcds',
    status: 'placeholder',
    description: 'A group of options where only one can be chosen.',
    importPath: `${COMPONENTS_PATH}/radio`,
    importNames: 'Radio, RadioGroup',
  },
  {
    to: '/dev/select',
    title: 'Select',
    kind: 'bcds',
    status: 'placeholder',
    description: 'A drop-down list for choosing from many options.',
    importPath: `${COMPONENTS_PATH}/select`,
    importNames: 'Select',
  },
  {
    to: '/dev/tag',
    title: 'Tag',
    kind: 'bcds',
    status: 'placeholder',
    description: 'A short label that describes or categorises an item.',
    importPath: `${COMPONENTS_PATH}/tag`,
    importNames: 'Tag, TagGroup, TagList',
  },
  {
    to: '/dev/tooltip',
    title: 'Tooltip',
    kind: 'bcds',
    status: 'placeholder',
    description: 'A short text label that appears on hover or focus.',
    importPath: `${COMPONENTS_PATH}/tooltip`,
    importNames: 'Tooltip, TooltipTrigger',
  },
  {
    to: '/dev/list-page',
    title: 'List page',
    kind: 'pattern',
    status: 'placeholder',
    description: 'Search, filter and page through a list of items, with the state kept in the URL.',
  },
  {
    to: '/dev/detail-page',
    title: 'Detail page',
    kind: 'pattern',
    status: 'placeholder',
    description: "One item's details, with its related actions.",
  },
  {
    to: '/dev/form-page',
    title: 'Form page',
    kind: 'pattern',
    status: 'placeholder',
    description: 'A form with labels, hints, validation and an error summary.',
  },
];

/** The entry for a path. Every dev route has one, so a missing entry is a mistake that should fail loudly. */
export function devPage(to: DevPagePath): DevPage {
  const page = DEV_PAGES.find((p) => p.to === to);
  if (!page) throw new Error(`No DEV_PAGES entry for ${to}`);
  return page;
}

/** The usage snippet for a page's import line. */
export function importCode(page: DevPage): string {
  if (!page.importPath) return '';
  if (!page.importNames) return `import '${page.importPath}';`;
  return `import { ${page.importNames} } from '${page.importPath}';`;
}

/** A group of dev pages, by kind: a section of the /dev index, a submenu of the Dev pages menu and a breadcrumb. */
export interface DevPageGroup {
  /** The group's section id on the /dev index, so `/dev#<id>` goes straight to it. */
  id: string;
  title: string;
  description: string;
  kind: DevPage['kind'];
  /** In `DEV_PAGES` order. */
  pages: readonly DevPage[];
}

function group(id: string, title: string, description: string, kind: DevPage['kind']): DevPageGroup {
  return { id, title, description, kind, pages: DEV_PAGES.filter((page) => page.kind === kind) };
}

export const DEV_PAGE_GROUPS: readonly DevPageGroup[] = [
  group(
    'foundations',
    'Foundations',
    "Guidance that isn't one component: colour, type, layout and icons.",
    'foundation',
  ),
  group('extended', 'Extended components', 'BCDS components with behaviour added here.', 'extended'),
  group('custom', 'Custom components', "Components BCDS doesn't have.", 'custom'),
  group(
    'bcds',
    'BCDS components',
    'BCDS components used as they ship, with guidance for using them in this project.',
    'bcds',
  ),
  group(
    'patterns',
    'Patterns',
    'Whole pages built from the components: tested, accessible starting points to copy.',
    'pattern',
  ),
];

/** The group a page belongs to. */
export function devPageGroup(page: DevPage): DevPageGroup | undefined {
  return DEV_PAGE_GROUPS.find(({ kind }) => kind === page.kind);
}
