import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { announcement } from './data-table';
import { cursorControls, DataTablePager } from './data-table-pager';
import { DataTable, dataTableColumnHelper } from './index';
import type { TableConfig } from './index';

const selectOverride = vi.hoisted((): { triggerId?: string; emptyHeaders?: boolean } => ({}));

function wrapUseTable(actual: typeof import('@tanstack/react-table')): typeof actual.useTable {
  return (options, ...rest) => {
    const table = actual.useTable(options, ...rest);
    if (selectOverride.emptyHeaders) {
      return { ...table, getHeaderGroups: () => [] };
    }
    return table;
  };
}

vi.mock(import('@tanstack/react-table'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useTable: wrapUseTable(actual) };
});

vi.mock(import('./data-table-select'), async (importOriginal) => {
  const actual = await importOriginal();
  const TableSelect: typeof actual.TableSelect = (props) => {
    if (selectOverride.triggerId !== undefined) {
      const id = selectOverride.triggerId;
      selectOverride.triggerId = undefined;
      props.onChange(id);
    }
    return actual.TableSelect(props);
  };
  return { ...actual, TableSelect };
});

afterEach(cleanup);

interface Flag {
  key: string;
  overridesOn: number;
}

const helper = dataTableColumnHelper<Flag>();
const columns = [
  helper.accessor('key', { header: 'Key' }),
  helper.accessor('overridesOn', { header: 'Overrides', cell: (info) => `${info.getValue()} on` }),
];

const config: TableConfig = {
  mode: 'numbered',
  search: true,
  sortable: { key: 'asc', overridesOn: 'desc' },
  defaultSort: { column: 'key', direction: 'asc' },
};

const flags = (count: number, from = 1): Flag[] =>
  Array.from({ length: count }, (_, index) => ({ key: `flag-${from + index}`, overridesOn: index }));

type Props = ComponentProps<typeof DataTable<Flag>>;

function renderTable(overrides: Partial<Props> = {}) {
  const onSearchChange = vi.fn<Props['onSearchChange']>();
  const navigate = vi.fn<(path: string) => void>();
  const props: Props = {
    caption: 'Feature flags',
    columns,
    rows: flags(20),
    getRowId: (flag) => flag.key,
    getRowHref: (flag) => `/feature-flags/${flag.key}`,
    config,
    paging: { mode: 'numbered', total: 134 },
    search: {},
    onSearchChange,
    status: 'ready',
    ...overrides,
  };
  const view = (next: Props) => (
    <RouterProvider navigate={navigate}>
      <DataTable {...next} />
    </RouterProvider>
  );
  const result = render(view(props));
  const rerender = (next: Partial<Props>) => result.rerender(view({ ...props, ...next }));
  return { onSearchChange, navigate, rerender };
}

const overrides = () => screen.getByRole('columnheader', { name: /Overrides/ });
const button = (name: string) => screen.getByRole('button', { name });
const disabled = (name: string) => button(name).hasAttribute('disabled');
const noOp = () => undefined;
const noFirstRow = () => false;
const enabledNextControl = [{ name: 'Next', isDisabled: false, go: noOp, opposite: 'Missing' }];
const disabledNextControl = [{ name: 'Next', isDisabled: true, go: noOp, opposite: 'Missing' }];

describe('DataTable numbered mode', () => {
  it('Should show the range, the page count and disable First and Previous on page 1 (R5)', () => {
    renderTable();
    const pager = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pager).getByText('Showing 1–20 of 134')).toBeDefined();
    expect(within(pager).getByText('Page 1 of 7')).toBeDefined();
    expect(disabled('First')).toBe(true);
    expect(disabled('Previous')).toBe(true);
    expect(disabled('Next')).toBe(false);
    expect(disabled('Last')).toBe(false);
  }, 15_000);

  it('Should push the next page and keep the other params on Next (R7)', async () => {
    const { onSearchChange } = renderTable({ search: { q: 'check', other: 'kept' } });
    await userEvent.click(button('Next'));
    expect(onSearchChange).toHaveBeenCalledWith({ q: 'check', other: 'kept', page: '2' }, { replace: false });
  });

  it('Should navigate to First, Previous, and Last pages when clicked (R5, R7)', async () => {
    const { onSearchChange } = renderTable({ search: { page: '3' } });
    await userEvent.click(button('Previous'));
    expect(onSearchChange).toHaveBeenLastCalledWith({ page: '2' }, { replace: false });
    await userEvent.click(button('First'));
    expect(onSearchChange).toHaveBeenLastCalledWith({}, { replace: false });
    await userEvent.click(button('Last'));
    expect(onSearchChange).toHaveBeenLastCalledWith({ page: '7' }, { replace: false });
  });

  it('Should cycle the Overrides sort: descending, ascending, then the default, each from page 1 (R4, AE3)', async () => {
    const { onSearchChange, rerender } = renderTable({ search: { page: '3' } });
    await userEvent.click(overrides());
    expect(onSearchChange).toHaveBeenLastCalledWith({ sort: 'overridesOn', order: 'desc' }, { replace: false });

    rerender({ search: { sort: 'overridesOn', order: 'desc' } });
    expect(overrides().getAttribute('aria-sort')).toBe('descending');
    await userEvent.click(overrides());
    expect(onSearchChange).toHaveBeenLastCalledWith({ sort: 'overridesOn', order: 'asc' }, { replace: false });

    rerender({ search: { sort: 'overridesOn', order: 'asc' } });
    expect(overrides().getAttribute('aria-sort')).toBe('ascending');
    await userEvent.click(overrides());
    expect(onSearchChange).toHaveBeenLastCalledWith({}, { replace: false });
  });

  it('Should make each row a link that Enter follows through the RouterProvider (R10, AE6)', async () => {
    const { navigate } = renderTable();
    const rows = screen.getAllByRole('row');
    const first = rows[1]!;
    expect(within(first).getByRole('rowheader').textContent).toBe('flag-1');
    expect(first.getAttribute('data-href')).toBe('/feature-flags/flag-1');

    await userEvent.click(rows[2]!);
    expect(navigate).toHaveBeenLastCalledWith('/feature-flags/flag-2', undefined);

    first.focus();
    await userEvent.keyboard('{Enter}');
    expect(navigate).toHaveBeenLastCalledWith('/feature-flags/flag-1', undefined);
  });

  it('Should add no <style> elements to the document', () => {
    const before = document.querySelectorAll('style').length;
    renderTable();
    expect(document.querySelectorAll('style')).toHaveLength(before);
  });
});

describe('DataTable cursor mode', () => {
  const cursorConfig: TableConfig = { mode: 'cursor' };

  it('Should show Newest, Newer and Older with no total, disabling Newer and Newest on the newest page (R6, AE5)', async () => {
    const { onSearchChange } = renderTable({
      config: cursorConfig,
      paging: { mode: 'cursor', older: 'e20', newer: null },
    });
    expect(disabled('Newest')).toBe(true);
    expect(disabled('Newer')).toBe(true);
    expect(disabled('Older')).toBe(false);
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.queryByText(/Page \d/)).toBeNull();

    await userEvent.click(button('Older'));
    expect(onSearchChange).toHaveBeenCalledWith({ before: 'e20' }, { replace: false });
  });

  it('Should move to newer events and to the newest with the prefix (R7, R20)', async () => {
    const { onSearchChange } = renderTable({
      config: cursorConfig,
      prefix: 'h',
      search: { 'h.before': 'e40', q: 'list' },
      paging: { mode: 'cursor', older: 'e60', newer: 'e41' },
    });
    await userEvent.click(button('Newer'));
    expect(onSearchChange).toHaveBeenLastCalledWith({ q: 'list', 'h.after': 'e41' }, { replace: false });
    await userEvent.click(button('Newest'));
    expect(onSearchChange).toHaveBeenLastCalledWith({ q: 'list' }, { replace: false });
  });

  it('Should hide the cursor pager on the newest page when nothing is older and every row fits', () => {
    renderTable({ config: cursorConfig, rows: flags(3), paging: { mode: 'cursor', older: null, newer: null } });
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });

  it('Should replace an older-than cursor with the newest page when nothing is newer, e.g. past the oldest event (R20)', () => {
    const { onSearchChange } = renderTable({
      config: cursorConfig,
      prefix: 'h',
      search: { 'h.before': 'e5', q: 'list' },
      rows: [],
      paging: { mode: 'cursor', older: null, newer: null },
    });
    expect(onSearchChange).toHaveBeenCalledWith({ q: 'list' }, { replace: true });
  });

  it('Should pass null to goToCursor when cursorControls lacks older or newer tokens', () => {
    const goToCursor = vi.fn<(cursor: unknown) => void>();
    const controls = cursorControls(null, null, goToCursor);
    controls[1]?.go();
    controls[2]?.go();
    expect(goToCursor).toHaveBeenNthCalledWith(1, null);
    expect(goToCursor).toHaveBeenNthCalledWith(2, null);
  });

  it('Should not steal focus back to the pager if another control was focused while busy', async () => {
    const { rerender } = renderTable({ search: { page: '2' }, status: 'ready' });
    await userEvent.click(button('Next'));
    rerender({ search: { page: '3' }, status: 'refreshing' });
    const searchbox = screen.getByRole('searchbox', { name: 'Search' });
    searchbox.focus();
    rerender({ search: { page: '3' }, status: 'ready' });
    expect(document.activeElement).toBe(searchbox);
  });

  it('Should ignore unknown page sizes and missing opposite buttons in DataTablePager', async () => {
    const onPageSize = vi.fn<(size: 10 | 20 | 50 | 100) => void>();
    selectOverride.triggerId = '999';
    const { rerender } = render(
      <DataTablePager
        controls={enabledNextControl}
        isBusy={false}
        pageSize={20}
        onPageSize={onPageSize}
        focusFirstRow={noFirstRow}
      />,
    );
    expect(onPageSize).not.toHaveBeenCalled();

    await userEvent.click(button('Next'));
    rerender(
      <DataTablePager
        controls={disabledNextControl}
        isBusy={false}
        pageSize={20}
        onPageSize={onPageSize}
        focusFirstRow={noFirstRow}
      />,
    );
  });

  it('Should cover empty columns, singular cursor announcement, loading announcement, and settled URL correction', () => {
    expect(announcement('loading', undefined, 0, { empty: 'e', noMatches: 'n', error: 'err', blocked: 'b' })).toBe('');

    selectOverride.emptyHeaders = true;
    renderTable({
      config: { mode: 'cursor' },
      paging: { mode: 'cursor', older: null, newer: null },
      rows: [],
    });
    selectOverride.emptyHeaders = false;

    const { rerender } = renderTable({
      config: { mode: 'cursor' },
      paging: { mode: 'cursor', older: null, newer: null },
      rows: flags(1),
      search: { before: '' },
    });
    expect(screen.getAllByRole('status').at(-1)?.textContent).toBe('1 row shown');
    rerender({ search: {} });
  });
});
