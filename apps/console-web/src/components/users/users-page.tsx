import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { Tab, TabList, TabPanel, Tabs, type TabsProps } from '@repo/design-system/components/tabs';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { PersonListItem, PersonListKind } from '../../api/people';
import { dateTime } from '../feature-flags/labels';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { PEOPLE_LIST_CONFIG, peopleKind, peopleListQuery, usePeopleList, withKind } from './use-people-list';

import styles from '../feature-flags/feature-flags.module.css';

const column = dataTableColumnHelper<PersonListItem>();

const LABELS: Readonly<Record<PersonListKind, { list: string; app: string }>> = {
  console: { list: 'Console users', app: 'SDG Console' },
  portal: { list: 'Portal users', app: 'the portal' },
};

/** The list's columns: each but the role a sort column, the name the row header; only console users have a role. */
function peopleColumns(kind: PersonListKind) {
  const columns = [
    column.accessor('displayName', { header: 'Name' }),
    column.accessor((person) => person.email ?? '', { id: 'email', header: 'Email' }),
    column.accessor('lastSignInAt', {
      header: kind === 'console' ? 'Last console sign-in' : 'Last portal sign-in',
      cell: (info) => <time dateTime={info.getValue()}>{dateTime.format(new Date(info.getValue()))}</time>,
    }),
  ];
  if (kind === 'portal') return columns;
  return [
    ...columns,
    column.display({
      id: 'role',
      header: 'Role',
      cell: (info) => (info.row.original.consoleAdmin ? 'Console admin' : '—'),
    }),
  ];
}

const personId = (person: PersonListItem) => person.principalId;
const NO_PEOPLE: readonly PersonListItem[] = [];

function messagesFor(kind: PersonListKind, isUnavailable: boolean) {
  const { list, app } = LABELS[kind];
  return {
    empty: `No one has signed in to ${app}.`,
    noMatches: `No ${list.toLowerCase()} match the search.`,
    // A 503 from a failed check (R9): retry in place, the session stays.
    error: isUnavailable
      ? 'Authorization is temporarily unavailable. Try again in a moment.'
      : `The ${list.toLowerCase()} couldn't be loaded. Try again in a moment.`,
  };
}

/** One kind's people a page at a time, search, sort and page in the URL; each row opens the person's page. */
function PeopleList({ kind }: Readonly<{ kind: PersonListKind }>) {
  const search = useSearch({ from: '/_app/users' });
  const navigate = useNavigate({ from: '/users' });
  const router = useRouter();
  const query = useMemo(() => peopleListQuery(kind, readTableState(search, PEOPLE_LIST_CONFIG).state), [kind, search]);
  const list = usePeopleList(query);
  const { data, error, refetch } = list;
  const columns = useMemo(() => peopleColumns(kind), [kind]);
  const getRowHref = useCallback(
    (person: PersonListItem) =>
      router.buildLocation({ to: '/people/$principalId', params: { principalId: person.principalId } }).href,
    [router],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) =>
      void navigate({ search: { ...stringParams(next), ...withKind({}, kind) }, replace, resetScroll: false }),
    [navigate, kind],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(() => messagesFor(kind, isUnavailable), [kind, isUnavailable]);
  return (
    <DataTable
      caption={LABELS[kind].list}
      hideCaption
      columns={columns}
      rows={data?.items ?? NO_PEOPLE}
      getRowId={personId}
      getRowHref={getRowHref}
      config={PEOPLE_LIST_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      keepToolbarWhenEmpty
      status={tableStatus(list)}
      onRetry={retry}
      messages={messages}
    />
  );
}

type Key = Parameters<NonNullable<TabsProps['onSelectionChange']>>[0];

/**
 * The Users page: everyone who has signed in, console users (the default) and portal users on their own tabs, the URL
 * holding the tab shown. Console admin is granted and revoked on each person's page. The app shell shows the title as
 * the page's `h1`.
 */
export function UsersPage() {
  const search = useSearch({ from: '/_app/users' });
  const navigate = useNavigate({ from: '/users' });
  const kind = peopleKind(search);
  const select = useCallback(
    (key: Key) => {
      const next = withKind(search, key);
      if (next) void navigate({ search: next, resetScroll: false });
    },
    [navigate, search],
  );
  return (
    <Tabs selectedKey={kind} onSelectionChange={select} className={styles.section}>
      <TabList aria-label="Users">
        <Tab id="console">{LABELS.console.list}</Tab>
        <Tab id="portal">{LABELS.portal.list}</Tab>
      </TabList>
      <TabPanel id="console">
        <PeopleList kind="console" />
      </TabPanel>
      <TabPanel id="portal">
        <PeopleList kind="portal" />
      </TabPanel>
    </Tabs>
  );
}
