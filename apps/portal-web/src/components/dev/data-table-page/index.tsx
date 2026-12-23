import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
  type DataTableStatus,
  type TableConfig,
} from '@repo/design-system/components/data-table';
import { Heading } from '@repo/design-system/components/heading';
import { Radio, RadioGroup } from '@repo/design-system/components/radio';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo, useState, type JSX } from 'react';

import { AccessibilityNotes, type KeyboardRow } from '../accessibility-notes';
import { AnatomyTable, type AnatomyRow } from '../anatomy-table';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
import {
  ACTIVITY,
  activityPage,
  APPLICATIONS,
  applicationsPage,
  STATUSES,
  type ActivityEvent,
  type Application,
} from './fixtures';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';
import { stringParams } from './string-search';

import styles from './data-table-page.module.css';

const page = devPage('/dev/data-table');

const apiRows = [
  ['caption', 'string', '—', 'Required. Names the table; shown above it unless hideCaption.'],
  ['hideCaption', 'boolean', 'false', 'Hides the caption visually, when a heading next to the table already says it.'],
  [
    'columns',
    'DataTableColumn<T>[]',
    '—',
    'Required. Built with dataTableColumnHelper. The first column is the row header. A column is sortable when config.sortable lists its id.',
  ],
  [
    'rows',
    'T[]',
    '—',
    'Required. The current page’s rows only. Keep the previous page’s while the next one loads (status="refreshing").',
  ],
  ['getRowId', '(row: T) => string', '—', 'Required. A stable id for each row.'],
  [
    'getRowHref',
    '(row: T) => string',
    '—',
    'Makes each row a link to that href, followed through the app’s router. Build it with router.buildLocation.',
  ],
  [
    'config',
    'TableConfig',
    '—',
    'Required. The mode, search, filters and sortable columns (see TableConfig below). Keep it stable, e.g. at module scope.',
  ],
  [
    'paging',
    'DataTablePaging',
    '—',
    'Required. What the server said about paging (see below). Its mode must match config.mode.',
  ],
  ['search', 'Record<string, unknown>', '—', 'Required. The route’s search params, every value a string.'],
  [
    'onSearchChange',
    '(next, { replace }) => void',
    '—',
    'Required. Writes the next search params to the URL, pushing a history entry or replacing the current one.',
  ],
  [
    'prefix',
    'string',
    '—',
    'Prefixes the table’s URL params (prefix.page, prefix.q), so more than one table can share a page.',
  ],
  [
    'status',
    "'loading' | 'refreshing' | 'ready' | 'error' | 'blocked'",
    '—',
    'Required. Where the rows stand; see States.',
  ],
  ['onRetry', '() => void', '—', 'Shows a Try again button after a failed load.'],
  [
    'messages',
    'Partial<DataTableMessages>',
    '—',
    'Replaces the empty, noMatches, error and blocked text. Say what the list holds, e.g. “No applications yet.”',
  ],
] as const satisfies readonly PropRow[];

const configRows = [
  [
    'mode',
    "'numbered' | 'cursor'",
    '—',
    'Required. numbered pages through a known total; cursor through older and newer items with no total.',
  ],
  ['search', 'boolean', 'false', 'Shows a search field. Its text is in the q param, applied 300ms after typing stops.'],
  [
    'filters',
    'TableFilter[]',
    '—',
    'A single-choice select per filter, each { key, label, options: { value, label }[] }, with Any first.',
  ],
  [
    'sortable',
    "Record<string, 'asc' | 'desc'>",
    '—',
    'The sortable column ids, each with the direction its first press sorts in.',
  ],
  [
    'defaultSort',
    '{ column, direction }',
    '—',
    'The sort when the URL has none. Left out of the URL while it applies.',
  ],
  [
    'isCursor',
    '(raw: string) => boolean',
    'any non-empty value',
    'Cursor mode: whether a cursor in the URL is one the server can use. Any other is dropped.',
  ],
] as const satisfies readonly PropRow[];

const pagingRows = [
  [
    "{ mode: 'numbered' }",
    '{ total: number; offset?: number }',
    '—',
    'total is the number of matching rows. offset is the one the server used, when it clamped a page past the end.',
  ],
  [
    "{ mode: 'cursor' }",
    '{ older: string | null; newer: string | null }',
    '—',
    'The cursors for the next older and next newer pages, or null when there are none.',
  ],
] as const satisfies readonly PropRow[];

const anatomyRows: readonly AnatomyRow[] = [
  {
    id: 'caption',
    region: 'Caption',
    prop: (
      <>
        <code>caption</code>, with <code>hideCaption</code>
      </>
    ),
  },
  {
    id: 'filters',
    region: 'Filters and Clear filters',
    prop: (
      <>
        <code>config.filters</code>; Clear filters shows while any is set
      </>
    ),
  },
  { id: 'search', region: 'Search', prop: <code>config.search</code> },
  {
    id: 'headers',
    region: 'Column headers and sort arrows',
    prop: (
      <>
        <code>columns</code>, with <code>config.sortable</code> and <code>config.defaultSort</code>
      </>
    ),
  },
  {
    id: 'rows',
    region: 'Rows',
    prop: (
      <>
        <code>rows</code> and <code>getRowId</code>; the first column is the row header; <code>getRowHref</code> makes
        rows links
      </>
    ),
  },
  {
    id: 'messages',
    region: 'Loading, empty, no matches and error messages',
    prop: (
      <>
        <code>status</code> and <code>messages</code>; Try again with <code>onRetry</code>
      </>
    ),
  },
  {
    id: 'pager',
    region: 'Footer: count, Rows per page and pager',
    prop: (
      <>
        <code>paging</code> and <code>config.mode</code>: First, Previous, Next and Last, or Newest, Newer and Older
      </>
    ),
  },
];

const keyboardRows = [
  ['Tab', 'Moves through the filters, search, the table and the footer. The table is a single stop.'],
  ['Down arrow', 'In the table, moves to the next row.'],
  ['Up arrow', 'Moves to the previous row, then up to the column headers.'],
  ['Right arrow', 'Moves to the next cell in the row.'],
  ['Left arrow', 'Moves to the previous cell.'],
  ['Enter', 'Follows a row link, sorts by the focused column header, or presses the focused button.'],
  ['Space', 'Sorts by the focused column header, or presses the focused button.'],
  ['Escape', 'In the search field, clears the search.'],
] as const satisfies readonly KeyboardRow[];

// #region wiring
/** The route's search params, a way to write them back, and the table's state read from them. */
function useTableUrl(config: TableConfig, prefix?: string) {
  const search = useSearch({ from: '/dev/data-table' });
  const navigate = useNavigate({ from: '/dev/data-table' });
  const onSearchChange = useCallback<DataTableSearchChange>(
    // resetScroll: false keeps the page where it is; the router would otherwise scroll back to the top.
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  const state = useMemo(() => readTableState(search, config, prefix).state, [search, config, prefix]);
  return { search, onSearchChange, state };
}
// #endregion wiring

// #region columns
const column = dataTableColumnHelper<Application>();
const date = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' });

const APPLICATION_COLUMNS = [
  column.accessor('reference', { header: 'Reference' }),
  column.accessor('service', { header: 'Service' }),
  column.accessor('status', { header: 'Status' }),
  column.accessor('submitted', {
    header: 'Submitted',
    cell: (info) => <time dateTime={info.getValue()}>{date.format(new Date(info.getValue()))}</time>,
  }),
];
// #endregion columns

const applicationId = (row: Application) => row.id;

// #region config
const APPLICATIONS_CONFIG: TableConfig = {
  mode: 'numbered',
  search: true,
  filters: [
    {
      key: 'status',
      label: 'Status',
      options: STATUSES.map((status) => ({ value: status.toLowerCase(), label: status })),
    },
  ],
  sortable: { reference: 'asc', service: 'asc', status: 'asc', submitted: 'desc' },
  defaultSort: { column: 'submitted', direction: 'desc' },
};
// #endregion config

// #region full-example
const APPLICATION_MESSAGES = {
  empty: 'No applications yet.',
  noMatches: 'No applications match the search or filters.',
};

function FullExample(): JSX.Element {
  const { search, onSearchChange, state } = useTableUrl(APPLICATIONS_CONFIG, 'full');
  // A real table fetches this page from its API (e.g. with TanStack Query) using `state`.
  const result = useMemo(() => applicationsPage(APPLICATIONS, state), [state]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: result.total, offset: result.offset }),
    [result.total, result.offset],
  );
  return (
    <DataTable
      caption="Your applications"
      columns={APPLICATION_COLUMNS}
      rows={result.items}
      getRowId={applicationId}
      config={APPLICATIONS_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix="full"
      status="ready"
      messages={APPLICATION_MESSAGES}
    />
  );
}
// #endregion full-example

// #region numbered
const NUMBERED_CONFIG: TableConfig = { mode: 'numbered' };

function NumberedExample(): JSX.Element {
  const { search, onSearchChange, state } = useTableUrl(NUMBERED_CONFIG, 'numbered');
  const result = useMemo(() => applicationsPage(APPLICATIONS, state), [state]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: result.total, offset: result.offset }),
    [result.total, result.offset],
  );
  return (
    <DataTable
      caption="Applications, numbered pages"
      columns={APPLICATION_COLUMNS}
      rows={result.items}
      getRowId={applicationId}
      config={NUMBERED_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix="numbered"
      status="ready"
    />
  );
}
// #endregion numbered

// #region cursor
const event = dataTableColumnHelper<ActivityEvent>();
const dateTime = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

const ACTIVITY_COLUMNS = [
  event.accessor('when', {
    header: 'When',
    cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
  }),
  event.accessor('who', { header: 'Who' }),
  event.accessor('action', { header: 'Action' }),
];

const CURSOR_CONFIG: TableConfig = { mode: 'cursor', isCursor: (raw) => /^[1-9]\d*$/.test(raw) };
const eventId = (row: ActivityEvent) => String(row.id);

function CursorExample(): JSX.Element {
  const { search, onSearchChange, state } = useTableUrl(CURSOR_CONFIG, 'cursor');
  const result = useMemo(() => activityPage(ACTIVITY, state), [state]);
  const paging = useMemo(
    () => ({ mode: 'cursor' as const, older: result.older, newer: result.newer }),
    [result.older, result.newer],
  );
  return (
    <DataTable
      caption="Account activity, newest first"
      columns={ACTIVITY_COLUMNS}
      rows={result.items}
      getRowId={eventId}
      config={CURSOR_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      prefix="cursor"
      status="ready"
    />
  );
}
// #endregion cursor

// #region one-page
const FEW_APPLICATIONS = APPLICATIONS.slice(0, 8);
const ONE_PAGE_PAGING = { mode: 'numbered' as const, total: FEW_APPLICATIONS.length };

function OnePageExample(): JSX.Element {
  const { search, onSearchChange } = useTableUrl(NUMBERED_CONFIG, 'few');
  return (
    <DataTable
      caption="Applications, all on one page"
      columns={APPLICATION_COLUMNS}
      rows={FEW_APPLICATIONS}
      getRowId={applicationId}
      config={NUMBERED_CONFIG}
      paging={ONE_PAGE_PAGING}
      search={search}
      onSearchChange={onSearchChange}
      prefix="few"
      status="ready"
    />
  );
}
// #endregion one-page

// #region row-links
interface PortalPage {
  to: '/' | '/services' | '/help' | '/contact-us';
  title: string;
  summary: string;
}

const PORTAL_PAGES: readonly PortalPage[] = [
  { to: '/', title: 'Home', summary: 'Find a service and sign in.' },
  { to: '/services', title: 'Services', summary: 'Search every service.' },
  { to: '/help', title: 'Help', summary: 'Account setup, services and privacy.' },
  { to: '/contact-us', title: 'Contact us', summary: 'Phone, email and in person.' },
];

const portalPage = dataTableColumnHelper<PortalPage>();
const PAGE_COLUMNS = [
  portalPage.accessor('title', { header: 'Page' }),
  portalPage.accessor('summary', { header: 'What’s there' }),
];
const PAGES_PAGING = { mode: 'numbered' as const, total: PORTAL_PAGES.length };
const pageId = (row: PortalPage) => row.to;

function RowLinksExample(): JSX.Element {
  const { search, onSearchChange } = useTableUrl(NUMBERED_CONFIG, 'links');
  const router = useRouter();
  const getRowHref = useCallback((row: PortalPage) => router.buildLocation({ to: row.to }).href, [router]);
  return (
    <DataTable
      caption="Portal pages"
      columns={PAGE_COLUMNS}
      rows={PORTAL_PAGES}
      getRowId={pageId}
      getRowHref={getRowHref}
      config={NUMBERED_CONFIG}
      paging={PAGES_PAGING}
      search={search}
      onSearchChange={onSearchChange}
      prefix="links"
      status="ready"
    />
  );
}
// #endregion row-links

// #region states
const STATES_CONFIG: TableConfig = { mode: 'numbered', search: true };
const SOME_APPLICATIONS = APPLICATIONS.slice(0, 30);
const CHOICES = ['ready', 'empty', 'loading', 'refreshing', 'error', 'blocked'] as const;
type Choice = (typeof CHOICES)[number] & (DataTableStatus | 'empty');
const isChoice = (value: string): value is Choice => (CHOICES as readonly string[]).includes(value);

function StatesExample(): JSX.Element {
  const [choice, setChoice] = useState<Choice>('ready');
  const changeChoice = useCallback((value: string) => {
    if (isChoice(value)) setChoice(value);
  }, []);
  const { search, onSearchChange, state } = useTableUrl(STATES_CONFIG, 'states');
  const result = useMemo(() => applicationsPage(choice === 'empty' ? [] : SOME_APPLICATIONS, state), [choice, state]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: result.total, offset: result.offset }),
    [result.total, result.offset],
  );
  const retry = useCallback(() => setChoice('ready'), []);
  return (
    <>
      <RadioGroup label="status" orientation="horizontal" flexWrap="wrap" value={choice} onChange={changeChoice}>
        <Radio value="ready">ready</Radio>
        <Radio value="empty">ready, no rows</Radio>
        <Radio value="loading">loading</Radio>
        <Radio value="refreshing">refreshing</Radio>
        <Radio value="error">error</Radio>
        <Radio value="blocked">blocked</Radio>
      </RadioGroup>
      <DataTable
        caption="Applications in each state"
        columns={APPLICATION_COLUMNS}
        rows={result.items}
        getRowId={applicationId}
        config={STATES_CONFIG}
        paging={paging}
        search={search}
        onSearchChange={onSearchChange}
        prefix="states"
        status={choice === 'empty' ? 'ready' : choice}
        onRetry={retry}
        messages={APPLICATION_MESSAGES}
      />
    </>
  );
}
// #endregion states

export function DataTablePage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <DevSection id="full-example" title="Full example">
        <p>
          Search, filter by status, sort by any column and page through the results. Every setting is in the URL (under{' '}
          <code>full.</code>), so Back undoes it and a copied link opens the same view.
        </p>
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          <FullExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          The table doesn&apos;t fetch anything. It reads its state (search, filters, sort, page) from the URL and
          writes changes back there. The app reads the same state with <code>readTableState</code>, asks its API for
          that page, and passes back the rows, what the server said about paging, and a <code>status</code>.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
        <p>
          The route keeps every search value a plain string (portal-web&apos;s router already does), and the table needs
          a way to write them. Each example on this page uses this hook:
        </p>
        <CodeBlock label="URL wiring" code={extractExample(source, 'wiring')} />
        <p>
          The examples stand in for an API with functions that search, sort and page made-up rows in memory, so
          they&apos;re always <code>ready</code>. Use the <code>refreshing</code> status while a real page loads.
        </p>
      </DevSection>

      <DevSection id="anatomy" title="Anatomy">
        <AnatomyTable component="Data table" caption="Data table parts" rows={anatomyRows} />
      </DevSection>

      <DevSection id="columns" title="Columns">
        <p>
          Build columns with <code>dataTableColumnHelper</code>, TanStack Table&apos;s column helper.{' '}
          <code>accessor</code> reads a field (or a function of the row) and infers its type; give a <code>cell</code>{' '}
          to render it differently, such as a date in a <code>&lt;time&gt;</code>. The column&apos;s id (the field name,
          or the <code>id</code> you give) is what <code>config.sortable</code> refers to. The first column is the row
          header, so make it the one that names the row.
        </p>
        <CodeBlock label="Columns" code={extractExample(source, 'columns')} />
      </DevSection>

      <DevSection id="search-filters-sorting" title="Search, filters and sorting">
        <p>
          <code>config</code> turns these on. Search applies once typing pauses, filters are single-choice selects
          starting at Any, and Clear filters appears while any filter is set. Pressing a sortable column sorts it in its
          first direction, then the opposite, then goes back to the default sort; the default sort&apos;s own column
          just toggles. Every change returns to the first page. The full example uses this config:
        </p>
        <CodeBlock label="Config" code={extractExample(source, 'config')} />
        <p>
          When nothing matches, the table shows the <code>noMatches</code> message and keeps the toolbar, so the search
          can be changed.
        </p>
      </DevSection>

      <DevSection id="pagination" title="Pagination">
        <p>
          The footer under the table holds the pager and Rows per page (10, 20, 50 or 100; 20 to start). Changing the
          rows per page returns to the first page. The table pages in one of two modes, set by <code>config.mode</code>,
          and <code>paging</code> must be in the same mode.
        </p>

        <Heading level={3}>Numbered</Heading>
        <p>
          For a list with a known total. The footer shows &quot;Showing 21–40 of 137&quot;, then First and Previous,
          &quot;Page 2 of 7&quot;, Next and Last. Pass the total in <code>paging</code>, and the offset the server used:
          when a URL asks for a page past the end, the server can return the last page and its offset, and the table
          corrects the URL to match.
        </p>
        <ExamplePreview label="Numbered pagination" code={extractExample(source, 'numbered')}>
          <NumberedExample />
        </ExamplePreview>

        <Heading level={3}>Cursor</Heading>
        <p>
          For a long list newest first, such as a history, where counting every row is too slow. There&apos;s no total
          or page number: Newest, Newer and Older. Pass the server&apos;s <code>older</code> and <code>newer</code>{' '}
          cursors (null at either end); the table puts the one pressed in the URL as <code>before</code> or{' '}
          <code>after</code>, for the server to read. Give <code>isCursor</code> so a cursor the server can&apos;t use
          is dropped from the URL.
        </p>
        <ExamplePreview label="Cursor pagination" code={extractExample(source, 'cursor')}>
          <CursorExample />
        </ExamplePreview>

        <Heading level={3}>Everything on one page</Heading>
        <p>
          When every row fits on one page at the default 20 rows (and at the chosen size, if smaller), the footer has
          nothing to do, so the table leaves it out. A cursor table can only tell on its newest page with nothing older.
        </p>
        <ExamplePreview label="Everything on one page" code={extractExample(source, 'one-page')}>
          <OnePageExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="row-links" title="Row links">
        <p>
          Give <code>getRowHref</code> to make each row a link: clicking or pressing Enter on a row follows it through
          the app&apos;s router. Build the href with <code>router.buildLocation</code>. A row link can&apos;t hold other
          interactive content, so don&apos;t combine it with buttons or links in cells.
        </p>
        <ExamplePreview label="Row links" code={extractExample(source, 'row-links')}>
          <RowLinksExample />
        </ExamplePreview>
      </DevSection>

      <DevSection id="states" title="States">
        <p>
          <code>status</code> says where the rows stand. <code>loading</code> is a first load, shown as skeleton rows.{' '}
          <code>refreshing</code> keeps the current rows, dimmed, while the next page, sort or search loads, and
          disables the pager. <code>error</code> shows the error message, and a Try again button when there&apos;s an{' '}
          <code>onRetry</code>. <code>blocked</code> is a search the edge firewall refused, which explains that some
          punctuation can be blocked. With no rows, a <code>ready</code> table says it&apos;s empty, or that nothing
          matches when a search or filter is set (search the example for &quot;zzz&quot;).
        </p>
        <ExamplePreview label="States" code={extractExample(source, 'states')}>
          <div className={styles['stack']}>
            <StatesExample />
          </div>
        </ExamplePreview>
      </DevSection>

      <AccessibilityNotes
        keyboard={keyboardRows}
        done={
          <>
            <li>
              The table is a react-aria grid named by its caption, with the first column as the row header. Arrow keys
              move between rows and cells; Tab moves past the table.
            </li>
            <li>
              A sorted column header has <code>aria-sort</code>, so screen readers say its direction. The arrows are
              hidden.
            </li>
            <li>
              The footer is a <code>nav</code> named &quot;Pagination&quot;. After a pager press, focus stays on the
              button, or moves to the first row when that button runs out of pages, so it&apos;s never lost.
            </li>
            <li>
              A status region announces the result once a load settles (&quot;Showing 1–20 of 137&quot;, or the empty,
              no-matches or error message), and the table is marked busy while it loads.
            </li>
            <li>
              Search, every filter and Rows per page have visible labels; the search&apos;s clear button is named.
            </li>
            <li>On narrow screens the toolbar and footer wrap, and the table scrolls sideways inside its frame.</li>
          </>
        }
        whenYouUse={
          <>
            <li>
              Write a caption that says what the table lists. Hide it only when a heading right next to the table
              already says the same thing.
            </li>
            <li>Make the first column the one that names each row, since it&apos;s read out as the row header.</li>
            <li>Keep column headers short and plain; they&apos;re repeated as screen readers move across cells.</li>
            <li>
              Set <code>messages</code> to say what the list holds (&quot;No applications yet.&quot;) rather than the
              generic text.
            </li>
            <li>
              Pass <code>refreshing</code> while a page loads, so the pager is disabled and the result is announced once
              it arrives.
            </li>
            <li>Don&apos;t put buttons or links in the cells of a table with row links. Use one or the other.</li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="DataTable props" rows={apiRows} />
        <PropTable caption="TableConfig" rows={configRows} />
        <PropTable caption="DataTablePaging" rows={pagingRows} />
      </DevSection>
    </DevPageLayout>
  );
}
