import { InlineAlert } from '@repo/design-system/components/inline-alert';
import type { JSX } from 'react';

import { ServicesPagination } from '../../services-page/pagination';
import { AccessibilityNotes } from '../accessibility-notes';
import { CodeBlock } from '../code-block';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, importCode } from '../dev-pages';
import { DevSection } from '../dev-section';
import { ExamplePreview } from '../example-preview';
import { extractExample } from '../extract-example';
import { PropTable, type PropRow } from '../prop-table';
// oxlint-disable-next-line import/default, import/no-self-import -- Vite's `?raw` query makes this file's text the default export, for "Show code".
import source from './index.tsx?raw';

import styles from './pagination-page.module.css';

const page = devPage('/dev/pagination');

const apiRows = [
  ['pageCount', 'number', '—', 'Required. How many page buttons to show, one per page. Next is disabled when it’s 1.'],
  [
    'summary',
    'string',
    '—',
    'Required. The results count after the controls, e.g. “Showing results 1 - 12 of 36 services”.',
  ],
] as const satisfies readonly PropRow[];

export function PaginationPage(): JSX.Element {
  return (
    <DevPageLayout title={page.title} description={page.description}>
      <InlineAlert
        variant="info"
        title="Rough page"
        description="This is ServicesPagination from portal-web's services page (src/components/services-page/pagination.tsx), not a design-system component. It's presentational only: page 1 is always current and pressing a page does nothing."
      />

      <DevSection
        id="full-example"
        title="Full example"
        description="Page 1 is the current page: bold, light blue with a 1px dark inset outline, at the same 4px radius as the hover."
      >
        <ExamplePreview label="Full example" code={extractExample(source, 'full-example')}>
          {/* #region full-example */}
          <ServicesPagination pageCount={3} summary="Showing results 1 - 12 of 36 services" />
          {/* #endregion full-example */}
        </ExamplePreview>
      </DevSection>

      <DevSection id="usage" title="Usage">
        <p>
          For paging a list that isn&apos;t a table, such as the services page&apos;s cards. It sits under the list,
          with a rule above it. For tabular data, use <code>DataTable</code>, which has its own pager.
        </p>
        <CodeBlock label="Usage" code={importCode(page)} />
      </DevSection>

      <DevSection
        id="page-counts"
        title="Page counts"
        description="One button per page. With one page, Previous and Next are both disabled."
      >
        <ExamplePreview label="Page counts" code={extractExample(source, 'page-counts')}>
          <div className={styles['rows']}>
            {/* #region page-counts */}
            <ServicesPagination pageCount={1} summary="Showing results 1 - 3 of 3 bookmarks" />
            <ServicesPagination pageCount={3} summary="Showing results 1 - 12 of 36 services" />
            <ServicesPagination pageCount={9} summary="Showing results 1 - 12 of 108 services" />
            {/* #endregion page-counts */}
          </div>
        </ExamplePreview>
      </DevSection>

      <DevSection id="not-built-yet" title="Not built yet">
        <p>What it would need to page a real list:</p>
        <ul>
          <li>A current page and a way to change it (props, or the URL&apos;s search params as DataTable does).</li>
          <li>Previous and Next that move a page and disable at either end; today only their disabled state is set.</li>
          <li>
            A way to shorten a long run of page buttons (e.g. 1 … 4 5 6 … 20). Every page gets a button now, so the
            9-page example above is already wide.
          </li>
          <li>The summary worked out from the page, page size and total, rather than passed in as text.</li>
          <li>Focus kept on the pager after a press, and the new range announced to screen readers.</li>
        </ul>
      </DevSection>

      <DevSection id="compared" title="Compared with DataTable">
        <p>
          DataTable&apos;s footer pages a table and isn&apos;t exported on its own, so it can&apos;t sit under a list of
          cards. Its URL helpers (<code>readTableState</code>, <code>writeTableState</code>) are exported, and could
          hold this pager&apos;s page too.
        </p>
        <table className={styles['table']}>
          <caption className={styles['visuallyHidden']}>This pager compared with DataTable&apos;s</caption>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              <th scope="col">Pagination (standalone)</th>
              <th scope="col">DataTable footer</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Buttons</th>
              <td>Previous and Next arrows, a button per page</td>
              <td>First, Previous, Next, Last</td>
            </tr>
            <tr>
              <th scope="row">Where you are</th>
              <td>The current page&apos;s button is marked</td>
              <td>&quot;Page X of Y&quot;</td>
            </tr>
            <tr>
              <th scope="row">Count</th>
              <td>Passed in as text, after the controls</td>
              <td>&quot;Showing X–Y of N&quot;, worked out, before the controls</td>
            </tr>
            <tr>
              <th scope="row">Rows per page</th>
              <td>No</td>
              <td>10, 20, 50 or 100</td>
            </tr>
            <tr>
              <th scope="row">State</th>
              <td>None yet</td>
              <td>In the URL</td>
            </tr>
          </tbody>
        </table>
      </DevSection>

      <AccessibilityNotes
        done={
          <>
            <li>
              It&apos;s a <code>nav</code> named &quot;Pagination&quot;.
            </li>
            <li>
              The arrows are named &quot;Previous page&quot; and &quot;Next page&quot;, each number &quot;Page N&quot;,
              and the current page has <code>aria-current=&quot;page&quot;</code>.
            </li>
            <li>The arrow icons are hidden.</li>
          </>
        }
        whenYouUseTitle="To look at before it's used for real"
        whenYouUse={
          <>
            <li>
              The current page is still a button that can be pressed. It may be better disabled, or plain text, so it
              isn&apos;t a control that does nothing.
            </li>
            <li>
              A page with two pagers (such as a list and a table) has two navigations both named &quot;Pagination&quot;;
              they&apos;d need names that tell them apart, e.g. &quot;Services pages&quot;.
            </li>
            <li>The count isn&apos;t announced when the page changes.</li>
          </>
        }
      />

      <DevSection id="api" title="API">
        <PropTable caption="ServicesPagination props" rows={apiRows} />
      </DevSection>
    </DevPageLayout>
  );
}
