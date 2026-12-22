import { Button } from '@repo/design-system/components/button';
import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import type { Admin } from '../../api/admins';
import { apiErrorKind } from '../../api/http';
import { dateTime } from '../feature-flags/labels';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import type { Outcome } from './change-outcome';
import { GrantDialog } from './grant-dialog';
import { RevokeDialog } from './revoke-dialog';
import { ADMIN_LIST_CONFIG, adminListQuery, useAdminList } from './use-admins';

import styles from '../feature-flags/feature-flags.module.css';

const column = dataTableColumnHelper<Admin>();

/** The admins' columns; each id but the actions' is a sort column, the name the row header. */
function adminColumns(onRevoke: (admin: Admin) => void) {
  return [
    column.accessor('displayName', { header: 'Name' }),
    column.accessor((admin) => admin.email ?? '', { id: 'email', header: 'Email' }),
    column.accessor('grantedAt', {
      header: 'Admin since',
      cell: (info) => {
        const at = info.getValue();
        return at ? <time dateTime={at}>{dateTime.format(new Date(at))}</time> : 'Not recorded';
      },
    }),
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => <RevokeButton admin={info.row.original} onRevoke={onRevoke} />,
    }),
  ];
}

function RevokeButton({ admin, onRevoke }: Readonly<{ admin: Admin; onRevoke: (admin: Admin) => void }>) {
  const revoke = useCallback(() => onRevoke(admin), [admin, onRevoke]);
  return (
    <Button
      size="small"
      variant="secondary"
      aria-label={`Revoke console admin from ${admin.displayName}`}
      onPress={revoke}
    >
      Revoke
    </Button>
  );
}

const adminId = (admin: Admin) => admin.principalId;
const NO_ADMINS: readonly Admin[] = [];

/** The current admins a page at a time, search, sort and page in the URL (R7); each row opens the person's page. */
function AdminList({ onRevoke }: Readonly<{ onRevoke: (admin: Admin) => void }>) {
  const search = useSearch({ from: '/_app/admins' });
  const navigate = useNavigate({ from: '/admins' });
  const router = useRouter();
  const query = useMemo(() => adminListQuery(readTableState(search, ADMIN_LIST_CONFIG).state), [search]);
  const list = useAdminList(query);
  const { data, error, refetch } = list;
  const columns = useMemo(() => adminColumns(onRevoke), [onRevoke]);
  const getRowHref = useCallback(
    (admin: Admin) =>
      router.buildLocation({ to: '/people/$principalId', params: { principalId: admin.principalId } }).href,
    [router],
  );
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: 'No one is a console admin.',
      noMatches: 'No console admins match the search.',
      // A 503 from a failed check (R9): retry in place, the session stays.
      error: isUnavailable
        ? 'Authorization is temporarily unavailable. Try again in a moment.'
        : "The console admins couldn't be loaded. Try again in a moment.",
    }),
    [isUnavailable],
  );
  return (
    <DataTable
      caption="Console admins"
      hideCaption
      columns={columns}
      rows={data?.items ?? NO_ADMINS}
      getRowId={adminId}
      getRowHref={getRowHref}
      config={ADMIN_LIST_CONFIG}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={messages}
    />
  );
}

/**
 * The console admin page (R7, R8): the admins in a DataTable, a dialog to grant admin to someone who has signed in to
 * the console, and one per row to revoke it, each with a reason. The app shell shows the title as the page's `h1`.
 */
export function AdminsPage() {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<Admin | null>(null);
  const openGrant = useCallback(() => {
    setOutcome(null);
    setGranting(true);
  }, []);
  const closeGrant = useCallback(() => setGranting(false), []);
  const openRevoke = useCallback((admin: Admin) => {
    setOutcome(null);
    setRevoking(admin);
  }, []);
  const closeRevoke = useCallback(() => setRevoking(null), []);
  const granted = useCallback((done: Outcome) => {
    setGranting(false);
    setOutcome(done);
  }, []);
  const revoked = useCallback((done: Outcome) => {
    setRevoking(null);
    setOutcome(done);
  }, []);

  return (
    <>
      <output className={styles.status} aria-label="Console admin updates">
        {outcome && <InlineAlert variant={outcome.variant} description={outcome.text} />}
      </output>
      <div className={styles.endAction}>
        <Button size="small" onPress={openGrant}>
          Grant console admin
        </Button>
      </div>
      <section className={styles.section} aria-label="Console admins">
        <AdminList onRevoke={openRevoke} />
      </section>
      <GrantDialog isOpen={granting} onClose={closeGrant} onDone={granted} />
      <RevokeDialog admin={revoking} onClose={closeRevoke} onDone={revoked} />
    </>
  );
}
