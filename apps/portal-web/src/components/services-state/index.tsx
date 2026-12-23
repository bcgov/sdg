import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useMemo } from 'react';

import { ApiError } from '../../api/http';

import styles from './services-state.module.css';

/** In place of the services until they first load. */
export function ServicesLoading() {
  return <output className={styles['message']}>Loading services…</output>;
}

/** In place of the services when none is published (AE10). */
export function NoServices() {
  return <p className={`${styles['message']} ${styles['empty']}`}>No services are published yet.</p>;
}

interface RetryAlertProps {
  title: string;
  description: string;
  onRetry: () => void;
}

/** What could not be loaded, with Try again. */
export function RetryAlert({ title, description, onRetry }: Readonly<RetryAlertProps>) {
  const retryButton = useMemo(
    () => (
      <Button variant="secondary" size="small" onPress={onRetry}>
        Try again
      </Button>
    ),
    [onRetry],
  );
  return <InlineAlert variant="danger" role="alert" title={title} description={description} buttons={retryButton} />;
}

interface ServicesErrorProps {
  error: unknown;
  /** The search that failed, if any: the edge's firewall can refuse one for its punctuation. */
  query?: string;
  onRetry: () => void;
}

/** Why the services aren't shown, with Try again, except for a blocked search, which would only be blocked again. */
export function ServicesError({ error, query, onRetry }: Readonly<ServicesErrorProps>) {
  if (query && error instanceof ApiError && error.kind === 'blocked') {
    return (
      <InlineAlert
        variant="danger"
        role="alert"
        title="The search was blocked"
        description="Some punctuation, such as an apostrophe, can be refused. Search for part of the text, without punctuation."
      />
    );
  }
  return (
    <RetryAlert
      title="Could not load services"
      description="Services couldn't be loaded right now. Try again in a moment."
      onRetry={onRetry}
    />
  );
}
