import { Button } from '@repo/design-system/components/button';
import { Dialog } from '@repo/design-system/components/dialog';
import { Form } from '@repo/design-system/components/form';
import { Heading } from '@repo/design-system/components/heading';
import { Modal } from '@repo/design-system/components/modal';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useEffect, useId, useState } from 'react';

import type { Organization } from '../../api/organizations';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { OrganizationFields } from './organization-fields';
import { useOrganizationForm } from './use-organization-form';
import { type OrganizationChoices, useOrganizationChoices } from './use-organizations';

import styles from '../platform/create-workspace.module.css';
import ownStyles from './organization-dialog.module.css';

interface OrganizationFormProps {
  /** The organization being edited; undefined adds one. */
  organization?: Organization;
  submitLabel: string;
  onSaved: (organization: Organization) => void;
  onPendingChange: (isPending: boolean) => void;
  onCancel: () => void;
}

/** Every field an organization has. A refused save keeps what was typed and says why by the field. */
function OrganizationForm({
  organization,
  choices,
  submitLabel,
  onSaved,
  onPendingChange,
  onCancel,
}: Readonly<OrganizationFormProps & { choices: OrganizationChoices }>) {
  const form = useOrganizationForm(organization, onSaved);
  const { values, errors, notice, isPending, submit, change, dismiss } = form;
  useEffect(() => onPendingChange(isPending), [isPending, onPendingChange]);
  return (
    <Form className={styles.form} validationBehavior="aria" onSubmit={submit}>
      <div ref={form.fields} className={`${styles.body} ${ownStyles.fields}`}>
        <OrganizationFields
          choices={choices}
          organization={organization}
          values={values}
          errors={errors}
          onChange={change}
        />
      </div>
      {notice && (
        <div className={ownStyles.notice}>
          <NoticeAlert notice={notice} onDismiss={dismiss} />
        </div>
      )}
      <div className={styles.footer}>
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isPending={isPending}>
          {submitLabel}
        </Button>
      </div>
    </Form>
  );
}

/** The form once its choices have loaded. */
function LoadedForm(props: Readonly<OrganizationFormProps>) {
  const { choices, error, retry } = useOrganizationChoices();
  if (choices) return <OrganizationForm {...props} choices={choices} />;
  const notice = error && loadFailureNotice(error, 'The form', retry);
  return (
    <div className={styles.body}>
      {notice ? <NoticeAlert notice={notice} /> : <Text elementType="p">Loading the form…</Text>}
    </div>
  );
}

interface OrganizationDialogProps extends Omit<OrganizationFormProps, 'onPendingChange' | 'onCancel'> {
  title: string;
  description?: string;
  isOpen: boolean;
  onClose: () => void;
}

/** Adds or edits an organization: the dialog's header and buttons stay in view while the fields scroll. */
export function OrganizationDialog({
  title,
  description,
  isOpen,
  onClose,
  ...form
}: Readonly<OrganizationDialogProps>) {
  const [isPending, setPending] = useState(false);
  const titleId = useId();
  const onOpenChange = useCallback(
    (open: boolean) => {
      if (!open) onClose();
    },
    [onClose],
  );
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={!isPending} isKeyboardDismissDisabled={isPending}>
      <Dialog aria-labelledby={titleId}>
        <div className={styles.dialog}>
          <div className={styles.header}>
            <Heading level={2} id={titleId}>
              {title}
            </Heading>
            {description && <p>{description}</p>}
          </div>
          <LoadedForm {...form} onPendingChange={setPending} onCancel={onClose} />
        </div>
      </Dialog>
    </Modal>
  );
}
