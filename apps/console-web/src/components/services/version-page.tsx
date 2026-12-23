import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useId, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import { textOf } from '../../api/localized';
import { type ServiceVersion, serviceVersionQueryOptions } from '../../api/services';
import { dateTime } from '../feature-flags/labels';
import { Link, TO_PARENT } from '../link';
import { DetailHeading } from '../page-header';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { Guide, LastSaved } from './guide';

import styles from '../platform/platform.module.css';

const VERSION_LABELS: Readonly<Record<ServiceVersion['state'], string>> = {
  draft: 'Draft',
  in_review: 'In review',
  published: 'Latest published version',
  superseded: 'Earlier version',
};

const HISTORY_SEARCH = { tab: 'history' };

function BackToService({ workspaceId, serviceId }: Readonly<Omit<VersionPageProps, 'versionId'>>) {
  const params = useMemo(() => ({ workspaceId, serviceId }), [workspaceId, serviceId]);
  return (
    <Link
      to="/w/$workspaceId/services/$serviceId"
      params={params}
      search={HISTORY_SEARCH}
      activeOptions={TO_PARENT}
      isButton
      buttonVariant="secondary"
      size="small"
    >
      Back to the service
    </Link>
  );
}

function VersionDetail({
  version,
  ...ids
}: Readonly<{ version: ServiceVersion } & Omit<VersionPageProps, 'versionId'>>) {
  const headingId = useId();
  const { publishedAt } = version;
  return (
    <>
      <section className={styles.header} aria-labelledby={headingId}>
        <div className={styles.title}>
          <div className={styles.titleRow}>
            <DetailHeading id={headingId}>{textOf(version.content.name)}</DetailHeading>
            <span className={styles.badge}>{VERSION_LABELS[version.state]}</span>
          </div>
          {publishedAt && (
            <p className={styles.description}>
              Published on <time dateTime={publishedAt}>{dateTime.format(new Date(publishedAt))}</time>
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <BackToService {...ids} />
        </div>
      </section>
      <LastSaved version={version} />
      <Guide version={version} />
    </>
  );
}

interface VersionPageProps {
  workspaceId: string;
  serviceId: string;
  versionId: string;
}

/** One version of a service as it was, which its history links to. */
export function VersionPage({ workspaceId, serviceId, versionId }: Readonly<VersionPageProps>) {
  const { data, error, refetch } = useQuery(serviceVersionQueryOptions(workspaceId, serviceId, versionId));
  const retry = useCallback(() => void refetch(), [refetch]);
  let body;
  if (data) body = <VersionDetail version={data} workspaceId={workspaceId} serviceId={serviceId} />;
  else if (apiErrorKind(error) === 'not-found') {
    body = <Text elementType="p">There is no such version of this service.</Text>;
  } else if (error) {
    const notice = loadFailureNotice(error, 'This version', retry);
    body = notice && <NoticeAlert notice={notice} />;
  } else body = <Text elementType="p">Loading the version…</Text>;
  return <div className={styles.page}>{body}</div>;
}
