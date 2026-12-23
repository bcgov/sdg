import type { TableState } from '@repo/design-system/components/data-table';

// Made-up rows and a stand-in for the server, so the examples page, sort and search without an API. A real table gets
// each page from its API instead.

export const STATUSES = ['Draft', 'Submitted', 'Approved', 'Declined'] as const;

export interface Application {
  id: string;
  reference: string;
  service: string;
  status: (typeof STATUSES)[number];
  /** An ISO date. */
  submitted: string;
}

const SERVICES = [
  'Fishing licence',
  'Hunting licence',
  'Business licence',
  'Park pass',
  'Birth certificate',
  'Medical Services Plan',
  'Driver’s licence renewal',
];

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 0, 5);

function application(index: number): Application {
  const number = String(index + 1).padStart(4, '0');
  return {
    id: number,
    reference: `APP-${number}`,
    service: SERVICES[index % SERVICES.length] ?? '',
    status: STATUSES[(index * 3) % STATUSES.length] ?? 'Draft',
    submitted: new Date(START + ((index * 37) % 330) * DAY_MS).toISOString().slice(0, 10),
  };
}

export const APPLICATIONS: readonly Application[] = Array.from({ length: 137 }, (_, index) => application(index));

type SortKey = 'reference' | 'service' | 'status' | 'submitted';
const isSortKey = (column: string): column is SortKey =>
  ['reference', 'service', 'status', 'submitted'].includes(column);

const collator = new Intl.Collator('en-CA', { sensitivity: 'base', numeric: true });

function matches(row: Application, { search, filters }: TableState): boolean {
  const text = search.toLowerCase();
  if (text && !`${row.reference}\n${row.service}`.toLowerCase().includes(text)) return false;
  return filters['status'] === undefined || row.status.toLowerCase() === filters['status'];
}

/** One page of `rows`, the way a numbered API answers: searched, filtered, sorted, a page past the end clamped. */
export function applicationsPage(rows: readonly Application[], state: TableState) {
  const column = state.sort && isSortKey(state.sort.column) ? state.sort.column : 'reference';
  const sign = state.sort?.direction === 'desc' ? -1 : 1;
  const sorted = rows
    .filter((row) => matches(row, state))
    .toSorted((a, b) => sign * collator.compare(a[column], b[column]) || collator.compare(a.id, b.id));
  const lastOffset = Math.max(0, Math.ceil(sorted.length / state.pageSize) - 1) * state.pageSize;
  const offset = Math.min((state.page - 1) * state.pageSize, lastOffset);
  return { items: sorted.slice(offset, offset + state.pageSize), total: sorted.length, offset };
}

export interface ActivityEvent {
  /** Higher is newer. */
  id: number;
  /** An ISO date-time. */
  when: string;
  who: string;
  action: string;
}

const PEOPLE = ['Avery Chen', 'Jordan Singh', 'Sam Okafor', 'Riley Tremblay', 'Morgan Lee'];
const ACTIONS = ['Signed in', 'Updated address', 'Submitted application', 'Downloaded receipt', 'Changed email'];
const NEWEST = Date.UTC(2026, 11, 2, 17, 30);
const EVENT_COUNT = 64;

/** Newest first, as a cursor API lists them. */
export const ACTIVITY: readonly ActivityEvent[] = Array.from({ length: EVENT_COUNT }, (_, index) => ({
  id: EVENT_COUNT - index,
  when: new Date(NEWEST - index * 47 * 60_000).toISOString(),
  who: PEOPLE[index % PEOPLE.length] ?? '',
  action: ACTIONS[(index * 2) % ACTIONS.length] ?? '',
}));

/** Where a page of `events` starts, the way a cursor API reads `before` and `after`. */
function cursorStart(events: readonly ActivityEvent[], state: TableState): number {
  const { cursor } = state;
  if (!cursor) return 0;
  if ('before' in cursor) {
    const start = events.findIndex((event) => event.id < Number(cursor.before));
    return start === -1 ? events.length : start;
  }
  const end = events.findIndex((event) => event.id <= Number(cursor.after));
  return Math.max(0, (end === -1 ? events.length : end) - state.pageSize);
}

/** One page of `events` and the cursors either side of it, or null at that end. */
export function activityPage(events: readonly ActivityEvent[], state: TableState) {
  const start = cursorStart(events, state);
  const items = events.slice(start, start + state.pageSize);
  const first = items[0];
  const last = items.at(-1);
  return {
    items,
    older: last && start + state.pageSize < events.length ? String(last.id) : null,
    newer: first && start > 0 ? String(first.id) : null,
  };
}
