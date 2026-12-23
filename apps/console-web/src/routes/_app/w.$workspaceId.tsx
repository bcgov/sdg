import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';

import { workspaceQueryOptions } from '../../api/workspaces';
import { useHasUnsavedWork } from '../../auth/unsaved-work';
import { loadFailureNotice, NoticeAlert } from '../../components/service-clients/notice';
import { ArchivedBanner } from '../../components/workspace/archived-banner';
import { NoAccess, noAccessReasonOf } from '../../components/workspace/no-access';
import { storeLastWorkspace } from '../../landing';

/**
 * Every page inside a workspace: `/w/$workspaceId/…`. The layout reads the workspace once for its pages and
 * the switcher, and guards them: a workspace refusal (archived, removed, role too low) or a missing workspace shows
 * the no-access page in place; an archived workspace a platform admin opened shows read-only, under the
 * Archived banner. A refetch that fails leaves the page as it was, and one that is refused does while the page holds
 * unsaved work, whose save then says what is wrong. Opening one that answers normally makes it the last-used workspace.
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

  const held = useHasUnsavedWork() && read.data !== undefined;
  const { error, refetch } = read;
  const notice = useMemo(
    () => (error ? loadFailureNotice(error, 'This workspace', () => void refetch()) : null),
    [error, refetch],
  );
  const reason = noAccessReasonOf(error);
  if (reason && !held) return <NoAccess reason={reason} workspaceId={workspaceId} />;
  if (!read.data) return notice && <NoticeAlert notice={notice} />;
  return (
    <>
      {read.data.readOnly ? <ArchivedBanner workspace={read.data} /> : null}
      <Outlet />
    </>
  );
}
