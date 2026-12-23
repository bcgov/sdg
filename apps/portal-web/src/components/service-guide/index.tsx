import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { ApiError } from '../../api/http';
import { serviceGuideQueryOptions } from '../../api/service-guide';
import { NotFound } from '../not-found';
import { PageLayout } from '../page-layout';
import { RetryAlert } from '../services-state';
import { Guide } from './guide';

import styles from './service-guide.module.css';

function GuideError({ onRetry }: Readonly<{ onRetry: () => void }>) {
  return (
    <RetryAlert
      title="Could not load this service"
      description="This service couldn't be loaded right now. Try again in a moment."
      onRetry={onRetry}
    />
  );
}

/** A published service's guide (F5), or the Not Found page for any other id, a draft's included (R30). */
export function ServiceGuidePage({ serviceId }: Readonly<{ serviceId: string }>) {
  const { data, error, refetch } = useQuery(serviceGuideQueryOptions(serviceId));
  const retry = useCallback(() => void refetch(), [refetch]);
  // Before the guide: one read earlier may have been unpublished since.
  if (error instanceof ApiError && error.kind === 'not-found') return <NotFound />;
  if (data) return <Guide guide={data} />;
  return (
    <PageLayout title="Service">
      {error ? <GuideError onRetry={retry} /> : <output className={styles['loading']}>Loading service…</output>}
    </PageLayout>
  );
}
