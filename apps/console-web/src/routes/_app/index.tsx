import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';

import { myWorkspacesQueryOptions } from '../../api/workspaces';
import { loadFailureNotice, NoticeAlert } from '../../components/service-clients/notice';
import { landingFor, readLastWorkspace } from '../../landing';

/** `/` resolves the landing (KTD19) once `console/me/workspaces` has answered (KTD20); it has no page of its own. */
export const Route = createFileRoute('/_app/')({
  component: Landing,
});

function Landing() {
  const { data, error, refetch } = useQuery(myWorkspacesQueryOptions);
  const navigate = useNavigate();
  const landing = useMemo(() => (data ? landingFor(data, readLastWorkspace()) : null), [data]);
  useEffect(() => {
    if (landing?.kind === 'workspace') {
      void navigate({ to: '/w/$workspaceId/overview', params: { workspaceId: landing.workspaceId }, replace: true });
    } else if (landing) {
      void navigate({ to: landing.kind === 'dashboard' ? '/dashboard' : '/no-workspace', replace: true });
    }
  }, [landing, navigate]);
  // Never the "ask to be added" page on a failure: an in-place retry (KTD20).
  const notice = useMemo(
    () => (error ? loadFailureNotice(error, 'Your workspaces', () => void refetch()) : null),
    [error, refetch],
  );
  return notice ? <NoticeAlert notice={notice} /> : null;
}
