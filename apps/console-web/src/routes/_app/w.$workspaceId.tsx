import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';

import { workspaceQueryOptions } from '../../api/workspaces';
import { loadFailureNotice, NoticeAlert } from '../../components/service-clients/notice';
import { ArchivedBanner } from '../../components/workspace/archived-banner';
import { NoAccess, noAccessReasonOf } from '../../components/workspace/no-access';
import { storeLastWorkspace } from '../../landing';

/**
 * Every page inside a workspace (KTD19): `/w/$workspaceId/…`. The layout reads the workspace once for its pages and
 * the switcher, and guards them: a workspace refusal (archived, removed, role too low) or a missing workspace shows
 * the no-access page in place (R31); an archived workspace a platform admin opened shows read-only, under the
 * Archived banner (AE4). Opening one that answers normally makes it the last-used workspace (KTD19).
 */
export const Route = createFileRoute('/_app/w/$workspaceId')({
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { workspaceId } = Route.useParams();
  const read = useQuery(workspaceQueryOptions(workspaceId));
  const usable = read.data !== undefined && !read.data.readOnly;
  useEffect(() => {
    if (usable) storeLastWorkspace(workspaceId);
  }, [usable, workspaceId]);

  const { error, refetch } = read;
  const notice = useMemo(
    () => (error ? loadFailureNotice(error, 'This workspace', () => void refetch()) : null),
    [error, refetch],
  );
  const reason = noAccessReasonOf(error);
  if (reason) return <NoAccess reason={reason} workspaceId={workspaceId} />;
  if (notice) return <NoticeAlert notice={notice} />;
  if (!read.data) return null;
  return (
    <>
      {read.data.readOnly ? <ArchivedBanner workspace={read.data} /> : null}
      <Outlet />
    </>
  );
}
