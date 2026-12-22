import { Card } from '@repo/design-system/components/card';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';

import { workspaceQueryOptions } from '../../api/workspaces';

import styles from './workspace.module.css';

const members = (count: number) => (count === 1 ? '1 member' : `${count} members`);

/**
 * A workspace's Overview (R27): its name, description and member count, and an empty state saying services are coming.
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
      <Card
        title="Services"
        titleElement="h2"
        description="Services are coming. Once they arrive, this workspace's services will be listed and managed here."
      />
    </div>
  );
}
