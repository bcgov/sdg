import { createFileRoute } from '@tanstack/react-router';

import type { StringSearch } from '../../components/feature-flags/table-search';
import { detailParams } from '../../components/platform/detail-search';
import { WorkspaceDetailPage } from '../../components/platform/workspace-detail-page';

export const Route = createFileRoute('/_app/workspaces/$workspaceId')({
  staticData: { title: 'Workspace' },
  // The tab, the members' `m.` and Activity's `a.` params, as plain strings (KTD8).
  validateSearch: (search: Record<string, unknown>): StringSearch => detailParams(search),
  component: WorkspaceRoute,
});

function WorkspaceRoute() {
  const { workspaceId } = Route.useParams();
  // A remount per workspace, so one workspace's dialogs and notices never carry over to another's.
  return <WorkspaceDetailPage key={workspaceId} workspaceId={workspaceId} />;
}
