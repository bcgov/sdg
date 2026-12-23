import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useQuery } from '@tanstack/react-query';

import type { ServiceVersion } from '../../api/services';
import { loginHref } from '../../auth/api';
import { currentUserQueryOptions } from '../../auth/use-current-user';
import type { SaveFailure } from './save-failure';

import styles from './service-form.module.css';

const time = new Intl.DateTimeFormat('en-CA', { timeStyle: 'short' });

function savedText({ updatedAt, missing }: ServiceVersion): string {
  // A dash, since the time already ends in a period ("12:08 p.m.").
  const at = `Saved at ${time.format(new Date(updatedAt))} –`;
  if (missing.length === 0) return `${at} it has everything it needs to be published.`;
  const sections = missing.length === 1 ? '1 section is' : `${missing.length} sections are`;
  return `${at} ${sections} still needed before it can be published.`;
}

const OPENS = {
  draft: ['/edit', 'Open the latest draft in a new tab'],
  service: ['', 'Open the service in a new tab'],
} as const;

/** Why the last save didn't go through. It stays in view by the button, wherever the form is scrolled to. */
function FailureAlert({
  failure,
  servicePath,
  onDismiss,
}: Readonly<{ failure: SaveFailure; servicePath: string; onDismiss: () => void }>) {
  const { title, description, opens } = failure;
  const [page, label] = OPENS[opens ?? 'service'];
  return (
    <InlineAlert variant="warning" role="alert" isCloseable onClose={onDismiss}>
      <div className={styles.alert}>
        <strong>{title}</strong>
        <p>{description}</p>
        {opens && (
          <a href={`${servicePath}${page}`} target="_blank" rel="noopener" className={styles.formLink}>
            {label}
          </a>
        )}
      </div>
    </InlineAlert>
  );
}

/**
 * Shown when the session ended while there are changes, which a trip to the sign-in page would lose (KTD14). Coming
 * back to this tab checks whether someone has signed in again.
 */
function SignInAgain({ returnTo }: Readonly<{ returnTo: string }>) {
  const { data: user } = useQuery({
    ...currentUserQueryOptions,
    refetchOnWindowFocus: (query) => (query.state.data === null ? 'always' : true),
  });
  if (user !== null) return null;
  return (
    <InlineAlert variant="warning" role="alert">
      <div className={styles.alert}>
        <strong>Your session ended</strong>
        <p>Your changes are not saved, but they are still on this page. Sign in again in a new tab, then save here.</p>
        <a href={loginHref(returnTo)} target="_blank" rel="noopener" className={styles.formLink}>
          Sign in again in a new tab
        </a>
      </div>
    </InlineAlert>
  );
}

interface SaveBarProps {
  workspaceId: string;
  serviceId: string;
  hasChanges: boolean;
  isPending: boolean;
  saved: ServiceVersion | null;
  failure: SaveFailure | null;
  onDismiss: () => void;
}

/** Save, always in view at the bottom, with where the draft stands and why it couldn't be saved. */
export function SaveBar(props: Readonly<SaveBarProps>) {
  const { workspaceId, serviceId, hasChanges, isPending, saved, failure, onDismiss } = props;
  const servicePath = `/w/${workspaceId}/services/${serviceId}`;
  return (
    <div className={styles.saveBar}>
      <SignInAgain returnTo={servicePath} />
      {failure && <FailureAlert failure={failure} servicePath={servicePath} onDismiss={onDismiss} />}
      <div className={styles.saveRow}>
        <Button type="submit" isPending={isPending}>
          Save draft
        </Button>
        {hasChanges && <span className={styles.hint}>Unsaved changes</span>}
        <output className={styles.hint} aria-label="Save updates">
          {saved && !hasChanges && savedText(saved)}
        </output>
      </div>
    </div>
  );
}
