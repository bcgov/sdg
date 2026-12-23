import { Card } from '@repo/design-system/components/card';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { workspaceQueryOptions } from '../../api/workspaces';
import { Link } from '../link';
import { WAITING_QUERY, WAITING_SEARCH } from '../services/list-search';
import { useServiceList } from '../services/use-services';

import styles from './workspace.module.css';

const members = (count: number) => (count === 1 ? '1 member' : `${count} members`);

const waiting = (count: number) =>
  count === 1 ? '1 service is waiting for review' : `${count} services are waiting for review`;

/** The way to the workspace's services, and how many of them wait for an admin's review. */
function ServicesCard({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const { data, isError } = useServiceList(workspaceId, WAITING_QUERY);
  const params = useMemo(() => ({ workspaceId }), [workspaceId]);
  const button = useMemo(
    () => (
      <Link to="/w/$workspaceId/services" params={params} isButton buttonVariant="secondary" size="small">
        Go to services
      </Link>
    ),
    [params],
  );
  return (
    <Card
      title="Services"
      titleElement="h2"
      description="The guides this workspace writes for residents."
      buttons={button}
    >
      {data && data.total > 0 && (
        <Link to="/w/$workspaceId/services" params={params} search={WAITING_SEARCH}>
          {waiting(data.total)}
        </Link>
      )}
      {data?.total === 0 && <Text elementType="p">No services are waiting for review.</Text>}
      {isError && <Text elementType="p">The number waiting for review couldn’t be loaded.</Text>}
    </Card>
  );
}

/**
 * A workspace's Overview: its name, description and member count, and its services.
 * The layout has already read the workspace, refusals included.
 */
export function OverviewPage({ workspaceId }: Readonly<{ workspaceId: string }>) {
  const { data: workspace } = useQuery(workspaceQueryOptions(workspaceId));
  if (!workspace) return null;
  return (
    <div className={styles.cards}>
      <Card title={workspace.name} titleElement="h2" description={workspace.description ?? 'No description yet.'}>
        <Text elementType="p">{members(workspace.memberCount)}</Text>
      </Card>
      <ServicesCard workspaceId={workspaceId} />
    </div>
  );
}
