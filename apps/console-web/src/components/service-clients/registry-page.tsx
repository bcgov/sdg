import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useCallback, useState } from 'react';

import type { ServiceClient } from '../../api/service-clients';
import { FormDialog } from '../feature-flags/form-dialog';
import { PageActions } from '../page-header';
import { AddClientForm } from './add-client-form';
import { ClientTable } from './client-table';

import styles from './registry.module.css';

/**
 * The service-account registry: the accounts in a DataTable, each row opening the account's own page, and a button that
 * opens the add form in a dialog. The app shell shows its title as the page's `h1`.
 */
export function RegistryPage() {
  const [status, setStatus] = useState('');
  const [isAdding, setAdding] = useState(false);
  const [isPending, setPending] = useState(false);
  const open = useCallback(() => setAdding(true), []);
  const close = useCallback(() => setAdding(false), []);
  const onAdded = useCallback((client: ServiceClient) => {
    setAdding(false);
    setStatus(`Added ${client.clientId}.`);
  }, []);
  return (
    <>
      <output className={styles.status} aria-label="Registry updates">
        {status && <InlineAlert variant="success" description={status} />}
      </output>
      <PageActions>
        <Button size="small" onPress={open}>
          Add service account
        </Button>
      </PageActions>
      <section className={styles.section} aria-label="Service accounts">
        <ClientTable />
      </section>
      <FormDialog title="Add a service account" isOpen={isAdding} isPending={isPending} onClose={close}>
        <AddClientForm onAdded={onAdded} onPendingChange={setPending} onCancel={close} />
      </FormDialog>
    </>
  );
}
