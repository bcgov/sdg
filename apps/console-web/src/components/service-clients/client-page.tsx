import { Button } from '@repo/design-system/components/button';
import type { DataTableSearch, DataTableSearchChange } from '@repo/design-system/components/data-table';
import { Heading } from '@repo/design-system/components/heading';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ServiceClient } from '../../api/service-clients';
import { DetailHeading } from '../page-header';
import { ClientHistory } from './client-history';
import { statusLabel } from './client-list';
import { loadFailureNotice, NoticeAlert } from './notice';
import { RemoveDialog } from './remove-dialog';
import { useServiceClients } from './use-registry';
import { useRegistryActions } from './use-registry-actions';

import flagStyles from '../feature-flags/feature-flags.module.css';
import styles from './registry.module.css';

type Actions = ReturnType<typeof useRegistryActions>;

function ClientActions({ client, actions }: Readonly<{ client: ServiceClient; actions: Actions }>) {
  const { toggle, askRemove, busyClientId, isRemoving } = actions;
  const onToggle = useCallback(() => toggle(client), [client, toggle]);
  const onRemove = useCallback(() => askRemove(client), [client, askRemove]);
  const isToggling = busyClientId !== undefined;
  return (
    <div className={styles.actions}>
      <Button size="small" variant="secondary" isPending={isToggling} isDisabled={isRemoving} onPress={onToggle}>
        {client.enabled ? 'Disable' : 'Enable'}
      </Button>
      <Button size="small" variant="secondary" danger isPending={isRemoving} isDisabled={isToggling} onPress={onRemove}>
        Remove
      </Button>
    </div>
  );
}

interface ClientHeaderProps {
  clientId: string;
  /** Undefined when no account has this client id, e.g. once it was removed. */
  client: ServiceClient | undefined;
  actions: Actions;
}

/** The account's client id, status and display name, with its actions at the right. */
function ClientHeader({ clientId, client, actions }: Readonly<ClientHeaderProps>) {
  return (
    <div className={flagStyles.flagHeader}>
      <div className={flagStyles.flagTitle}>
        <div className={flagStyles.titleRow}>
          <DetailHeading className={flagStyles.flagKey}>{clientId}</DetailHeading>
          <span className={`${flagStyles.badge} ${client?.enabled ? flagStyles.badgeOn : ''}`}>
            {client ? statusLabel(client.enabled) : 'Not registered'}
          </span>
        </div>
        <p>{client ? client.displayName : "This service account isn't registered, so it can't call the gateway."}</p>
      </div>
      {client && <ClientActions client={client} actions={actions} />}
    </div>
  );
}

/** Moves focus to the history after the commit that removed the account (its Remove button is gone). */
function useFocusAfterRemoval() {
  const historyRef = useRef<HTMLElement>(null);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request > 0) historyRef.current?.focus();
  }, [request]);
  const focusHistory = useCallback(() => setRequest((count) => count + 1), []);
  return { historyRef, focusHistory };
}

interface ClientPageProps {
  clientId: string;
  search: DataTableSearch;
  onSearchChange: DataTableSearchChange;
}

/**
 * One service account: its status, disable, enable and remove, and its history, which outlives it: after a removal the
 * page stays, saying the account isn't registered.
 */
export function ClientPage({ clientId, search, onSearchChange }: Readonly<ClientPageProps>) {
  const { data: clients, error, refetch } = useServiceClients();
  const retry = useCallback(() => void refetch(), [refetch]);
  const { historyRef, focusHistory } = useFocusAfterRemoval();
  const actions = useRegistryActions(focusHistory);
  if (!clients) {
    const notice = error && loadFailureNotice(error, 'This service account', retry);
    if (error) return notice && <NoticeAlert notice={notice} />;
    return <Text elementType="p">Loading the service account…</Text>;
  }
  return (
    <div className={styles.page}>
      <div className={styles.notices}>
        <output className={styles.status} aria-label="Registry updates">
          {actions.status && <InlineAlert variant="success" description={actions.status} />}
        </output>
        {actions.notice && <NoticeAlert notice={actions.notice} onDismiss={actions.dismiss} />}
      </div>
      <ClientHeader clientId={clientId} client={clients.find((c) => c.clientId === clientId)} actions={actions} />
      <section ref={historyRef} tabIndex={-1} className={styles.history} aria-labelledby="history-heading">
        <Heading level={2} id="history-heading">
          History
        </Heading>
        <ClientHistory clientId={clientId} search={search} onSearchChange={onSearchChange} />
      </section>
      <RemoveDialog
        client={actions.removing}
        isPending={actions.isRemoving}
        onConfirm={actions.confirmRemove}
        onCancel={actions.cancelRemove}
      />
    </div>
  );
}
