import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useId, useMemo, useState } from 'react';

import { apiErrorKind } from '../../api/http';
import { textOf } from '../../api/localized';
import { type ConsoleService, serviceQueryOptions } from '../../api/services';
import { useHasUnsavedWork } from '../../auth/unsaved-work';
import { Link, TO_PARENT } from '../link';
import { useOrganizationChoices } from '../organizations/use-organizations';
import { DetailHeading } from '../page-header';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { currentVersion } from '../services/labels';
import { ReturnedComment } from '../services/service-alerts';
import { useWorkspaceAccess } from '../workspace/use-workspace-access';
import { type FormStart, ServiceForm } from './service-form';

import styles from '../platform/platform.module.css';

interface PageProps {
  workspaceId: string;
  serviceId: string;
}

/** Why there is no form for this service now, and what to do about it; null when it can be edited. */
function whyNotEditable(service: ConsoleService, canEdit: boolean): string | null {
  if (!canEdit) return 'You can read this service, but not change it.';
  if (service.open?.state === 'in_review') {
    return 'This service is in review, so it can’t be edited. Withdraw it from review on its page first.';
  }
  return service.open ? null : 'There is no draft to edit. Start a draft on the service’s page first.';
}

function EditHeader({ service }: Readonly<{ service: ConsoleService }>) {
  const headingId = useId();
  const { id, workspaceId } = service;
  const params = useMemo(() => ({ workspaceId, serviceId: id }), [workspaceId, id]);
  const shown = currentVersion(service);
  return (
    <section className={styles.header} aria-labelledby={headingId}>
      <DetailHeading id={headingId}>Edit {shown ? textOf(shown.content.name) : 'service'}</DetailHeading>
      <div className={styles.actions}>
        <Link
          to="/w/$workspaceId/services/$serviceId"
          params={params}
          activeOptions={TO_PARENT}
          isButton
          buttonVariant="secondary"
          size="small"
        >
          Back to the service
        </Link>
      </div>
    </section>
  );
}

/** The service as core-api has it now, and what the form needs to start: a cached draft may be an earlier revision. */
function useFormStart({ workspaceId, serviceId }: PageProps) {
  const access = useWorkspaceAccess(workspaceId);
  const service = useQuery(serviceQueryOptions(workspaceId, serviceId));
  const { choices, error: choicesError, retry: retryChoices } = useOrganizationChoices();
  const [start, setStart] = useState<FormStart | null>(null);
  // Changes nobody saved outlast losing the access, the session or the draft they were made with.
  const isHeld = useHasUnsavedWork() && start !== null;
  const { data, error, isFetchedAfterMount, refetch } = service;
  const isRead = data !== undefined && access !== null && (start !== null || (isFetchedAfterMount && !error));
  const refusal = isRead && !isHeld ? whyNotEditable(data, access.canEdit) : null;
  const draft = data?.open;
  if (start === null && isRead && refusal === null && draft && choices) setStart({ draft, choices });
  // The form is gone and nothing in it was unsaved, so the next one starts from the draft as it is by then.
  if (start !== null && refusal !== null) setStart(null);
  const retry = useCallback(() => {
    if (error) void refetch();
    retryChoices();
  }, [error, refetch, retryChoices]);
  return { service: data, start, isHeld, refusal, error: error ?? choicesError, retry };
}

/** Workspace › Services › a service › Edit: the form, for those who can edit a service that has a draft. */
export function ServiceFormPage(props: Readonly<PageProps>) {
  const { service, start, isHeld, refusal, error, retry } = useFormStart(props);
  let body: ReactNode;
  if (!isHeld && apiErrorKind(error) === 'not-found') {
    return <Text elementType="p">There is no such service in this workspace. It may have been deleted or moved.</Text>;
  }
  if (refusal) body = <Text elementType="p">{refusal}</Text>;
  else if (service && start) {
    body = (
      <>
        <ReturnedComment service={service} />
        <ServiceForm service={service} start={start} />
      </>
    );
  } else if (error) {
    const notice = loadFailureNotice(error, 'The form', retry);
    body = notice && <NoticeAlert notice={notice} />;
  } else body = <Text elementType="p">Loading the form…</Text>;
  return (
    <div className={styles.page}>
      {service && <EditHeader service={service} />}
      {body}
    </div>
  );
}
