import {
  DataTable,
  dataTableColumnHelper,
  readTableState,
  type DataTableSearchChange,
} from '@repo/design-system/components/data-table';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { codeListsQueryOptions } from '../../api/code-lists';
import { apiErrorKind } from '../../api/http';
import { textOf } from '../../api/localized';
import type { Organization } from '../../api/organizations';
import { stringParams } from '../feature-flags/table-search';
import { tableStatus } from '../feature-flags/use-feature-flags';
import { AddOrganizationAction } from './add-organization';
import { organizationListConfig, organizationListQuery } from './list-search';
import { RetiredBadge } from './retired-badge';
import { useOrganizationList } from './use-organizations';

import styles from '../platform/platform.module.css';

const column = dataTableColumnHelper<Organization>();

const COLUMNS = [
  column.accessor(({ prefLabel }) => textOf(prefLabel), { id: 'name', header: 'Name' }),
  column.accessor(({ classification }) => (classification ? textOf(classification.prefLabel) : '—'), {
    id: 'classification',
    header: 'Type',
  }),
  column.accessor(({ spatial }) => textOf(spatial.prefLabel), { id: 'region', header: 'Region' }),
  column.display({
    id: 'status',
    header: 'Status',
    cell: (info) => <RetiredBadge organization={info.row.original} />,
  }),
];

const organizationId = (organization: Organization) => organization.id;
const NO_ORGANIZATIONS: readonly Organization[] = [];

/** The address's search, filters, sort and page, and the way to change them. */
function useListSearch() {
  const search = useSearch({ from: '/_app/organizations' });
  const navigate = useNavigate({ from: '/organizations' });
  const { data: lists } = useQuery(codeListsQueryOptions);
  const config = useMemo(() => organizationListConfig(lists?.organizationTypes, search['type']), [lists, search]);
  const query = useMemo(() => organizationListQuery(readTableState(search, config).state), [search, config]);
  const onSearchChange = useCallback<DataTableSearchChange>(
    (next, { replace }) => void navigate({ search: stringParams(next), replace, resetScroll: false }),
    [navigate],
  );
  return { search, config, query, onSearchChange };
}

/** Every organization a page at a time, each row opening its page. */
function OrganizationList() {
  const { search, config, query, onSearchChange } = useListSearch();
  const router = useRouter();
  const list = useOrganizationList(query);
  const { data, error, refetch } = list;
  const getRowHref = useCallback(
    ({ id }: Organization) =>
      router.buildLocation({ to: '/organizations/$organizationId', params: { organizationId: id } }).href,
    [router],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const paging = useMemo(
    () => ({ mode: 'numbered' as const, total: data?.total ?? 0, offset: data?.offset }),
    [data?.total, data?.offset],
  );
  const isUnavailable = apiErrorKind(error) === 'unavailable';
  const messages = useMemo(
    () => ({
      empty: 'No organizations yet. Add one so services can name it.',
      noMatches: 'No organizations match the search or filters.',
      error: isUnavailable
        ? 'The service is temporarily unavailable. Try again in a moment.'
        : "The organizations couldn't be loaded. Try again in a moment.",
    }),
    [isUnavailable],
  );
  return (
    <DataTable
      caption="Organizations"
      hideCaption
      columns={COLUMNS}
      rows={data?.items ?? NO_ORGANIZATIONS}
      getRowId={organizationId}
      getRowHref={getRowHref}
      config={config}
      paging={paging}
      search={search}
      onSearchChange={onSearchChange}
      status={tableStatus(list)}
      onRetry={retry}
      messages={messages}
    />
  );
}

/** Platform › Organizations: the public organizations services can name, and Add organization. */
export function OrganizationsPage() {
  return (
    <div className={styles.page}>
      <AddOrganizationAction />
      <section aria-label="Organizations">
        <OrganizationList />
      </section>
    </div>
  );
}
