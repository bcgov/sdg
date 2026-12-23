import type { DataTableSearch, DataTableSearchChange } from '@repo/design-system/components/data-table';
import { Heading } from '@repo/design-system/components/heading';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo } from 'react';

import { apiErrorKind } from '../../api/http';
import type { PersonDetail, PersonRoles } from '../../api/people';
import { ConsoleAdminPanel } from '../admins/console-admin-panel';
import { dateTime } from '../feature-flags/labels';
import { DetailHeading } from '../page-header';
import { loadFailureNotice, type Notice, NoticeAlert } from '../service-clients/notice';
import { RoleHistoryTable } from './role-history-table';
import { roleNameLabel } from './role-labels';
import { usePerson } from './use-role-history';

import flagStyles from '../feature-flags/feature-flags.module.css';
import styles from './role-history.module.css';

const when = (at: string | null) => (at ? <time dateTime={at}>{dateTime.format(new Date(at))}</time> : 'Never');

function Details({ person }: Readonly<{ person: PersonDetail }>) {
  return (
    <section className={flagStyles.panel} aria-labelledby="person-heading">
      <DetailHeading id="person-heading">{person.displayName}</DetailHeading>
      <dl className={styles.details}>
        <dt>Email</dt>
        <dd>{person.email ?? 'No email'}</dd>
        <dt>First signed in</dt>
        <dd>{when(person.createdAt)}</dd>
        <dt>Last portal sign-in</dt>
        <dd>{when(person.portalSignedInAt)}</dd>
        <dt>Last console sign-in</dt>
        <dd>{when(person.consoleSignedInAt)}</dd>
      </dl>
    </section>
  );
}

/** The roles held now, or a retryable notice when OpenFGA couldn't answer. */
function Roles({ roles, onRetry }: Readonly<{ roles: PersonRoles; onRetry: () => void }>) {
  const unavailable = useMemo<Notice>(
    () => ({
      variant: 'warning',
      title: 'Roles unavailable',
      description: 'Authorization is temporarily unavailable, so the roles held now can’t be shown.',
      retry: onRetry,
    }),
    [onRetry],
  );
  return (
    <section className={flagStyles.panel} aria-labelledby="roles-heading">
      <Heading level={2} id="roles-heading">
        Roles
      </Heading>
      {roles.status === 'unavailable' && <NoticeAlert notice={unavailable} />}
      {roles.status === 'ok' && roles.held.length === 0 && <Text elementType="p">No roles.</Text>}
      {roles.status === 'ok' && roles.held.length > 0 && (
        <ul className={styles.roles}>
          {roles.held.map((role) => (
            <li key={role}>{roleNameLabel(role)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface PersonPageProps {
  principalId: string;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/** A person's details, the roles they hold now, their console admin to grant or revoke, and their role history. */
export function PersonPage({ principalId, search, onSearchChange }: Readonly<PersonPageProps>) {
  const { data: person, error, isPending, refetch } = usePerson(principalId);
  const retry = useCallback(() => void refetch(), [refetch]);
  if (isPending) return <Text elementType="p">Loading…</Text>;
  if (!person) {
    const kind = apiErrorKind(error);
    if (kind === 'not-found' || kind === 'invalid') {
      return <InlineAlert variant="warning" title="No one with this id has signed in" description={principalId} />;
    }
    const notice = loadFailureNotice(error, 'This person', retry);
    return notice ? <NoticeAlert notice={notice} /> : null;
  }
  return (
    <div className={flagStyles.panels}>
      <Details person={person} />
      <Roles roles={person.roles} onRetry={retry} />
      <ConsoleAdminPanel person={person} />
      <section className={flagStyles.panel} aria-labelledby="person-history-heading">
        <Heading level={2} id="person-history-heading">
          Role history
        </Heading>
        <RoleHistoryTable
          caption={`Role changes for ${person.displayName}, newest first`}
          principalId={principalId}
          search={search}
          onSearchChange={onSearchChange}
          empty={`${person.displayName} has no role history.`}
        />
      </section>
    </div>
  );
}
