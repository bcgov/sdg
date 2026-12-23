import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useCallback, useState } from 'react';

import { textOf } from '../../api/localized';
import type { Organization } from '../../api/organizations';
import { PageActions } from '../page-header';
import { OrganizationDialog } from './organization-dialog';

import styles from '../platform/platform.module.css';

/** The Add organization button, its dialog, and the confirmation it leaves in a polite live region. */
export function AddOrganizationAction() {
  const [isOpen, setOpen] = useState(false);
  const [added, setAdded] = useState('');
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const onSaved = useCallback((organization: Organization) => {
    setOpen(false);
    setAdded(`Added ${textOf(organization.prefLabel)}.`);
  }, []);
  return (
    <>
      <output className={styles.status} aria-label="Organization updates">
        {added && <InlineAlert variant="success" description={added} />}
      </output>
      <PageActions>
        <Button size="small" onPress={open}>
          Add organization
        </Button>
      </PageActions>
      <OrganizationDialog
        title="Add organization"
        description="Services can name it as soon as it is added."
        submitLabel="Add organization"
        isOpen={isOpen}
        onSaved={onSaved}
        onClose={close}
      />
    </>
  );
}
