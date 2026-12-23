import { Button } from '@repo/design-system/components/button';
import { Dialog } from '@repo/design-system/components/dialog';
import { Form } from '@repo/design-system/components/form';
import { Heading } from '@repo/design-system/components/heading';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Modal } from '@repo/design-system/components/modal';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback, useEffect, useId, useState } from 'react';

import { PageActions } from '../page-header';
import { NoticeAlert } from '../service-clients/notice';
import type { CreateOutcome } from './create-with-members';
import { NewMembersField } from './new-members';
import { useCreateWorkspace } from './use-create-workspace';

import styles from './create-workspace.module.css';

const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;

interface CreateFormProps {
  onCreated: (outcome: CreateOutcome) => void;
  onPendingChange: (isPending: boolean) => void;
  onCancel: () => void;
}

/** Name, description and people. A refused create keeps what was typed and says why by the field. */
function CreateWorkspaceForm({ onCreated, onPendingChange, onCancel }: Readonly<CreateFormProps>) {
  const form = useCreateWorkspace(onCreated);
  const { errors, notice, isPending } = form;
  useEffect(() => onPendingChange(isPending), [isPending, onPendingChange]);
  return (
    <Form className={styles.form} validationBehavior="aria" onSubmit={form.submit}>
      <div className={styles.body}>
        <TextField
          label="Name"
          name="name"
          maxLength={NAME_MAX}
          value={form.name}
          onChange={form.changeName}
          isInvalid={errors.name !== undefined}
          errorMessage={errors.name}
        />
        <TextArea
          label="Description (optional)"
          name="description"
          maxLength={DESCRIPTION_MAX}
          value={form.description}
          onChange={form.setDescription}
        />
        <NewMembersField members={form.members} error={errors.members} />
        {notice && <NoticeAlert notice={notice} onDismiss={form.dismiss} />}
      </div>
      <div className={styles.footer}>
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isDisabled={!form.canSubmit} isPending={isPending}>
          Create workspace
        </Button>
      </div>
    </Form>
  );
}

interface CreateWorkspaceDialogProps extends Omit<CreateFormProps, 'onPendingChange' | 'onCancel'> {
  isOpen: boolean;
  onClose: () => void;
}

/** The dialog: its header and buttons stay in view while the form between them scrolls. */
function CreateWorkspaceDialog({ isOpen, onClose, onCreated }: Readonly<CreateWorkspaceDialogProps>) {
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
              Create workspace
            </Heading>
            <p>A workspace holds a team’s services and members.</p>
          </div>
          <CreateWorkspaceForm onCreated={onCreated} onPendingChange={setPending} onCancel={onClose} />
        </div>
      </Dialog>
    </Modal>
  );
}

/** What the page says once a workspace is created; anyone whose access isn't in place is named. */
interface Created {
  readonly variant: 'success' | 'warning';
  readonly text: string;
}

const nameList = new Intl.ListFormat('en-CA', { type: 'conjunction' });

function createdText({ workspace, pending, notAdded }: CreateOutcome): Created {
  const parts = [`Created ${workspace.name}.`];
  if (pending.length > 0) {
    parts.push(
      `Access is pending for ${nameList.format(pending)}: they can open it once the access is confirmed, usually within a few minutes.`,
    );
  }
  if (notAdded.length > 0) {
    parts.push(`${nameList.format(notAdded)} couldn't be added. Open the workspace and add them from Members.`);
  }
  return { variant: parts.length > 1 ? 'warning' : 'success', text: parts.join(' ') };
}

interface CreateWorkspaceActionProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * The Create workspace button, its dialog, and the confirmation it leaves in a polite live region. The
 * new workspace shows in the lists, the dashboard and, for its members, the switcher on their next page.
 */
export function CreateWorkspaceAction({ isOpen, onOpenChange }: Readonly<CreateWorkspaceActionProps>) {
  const [created, setCreated] = useState<Created | null>(null);
  const open = useCallback(() => onOpenChange(true), [onOpenChange]);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const onCreated = useCallback(
    (outcome: CreateOutcome) => {
      onOpenChange(false);
      setCreated(createdText(outcome));
    },
    [onOpenChange],
  );
  return (
    <>
      <output className={styles.status} aria-label="Workspace updates">
        {created && <InlineAlert variant={created.variant} description={created.text} />}
      </output>
      <PageActions>
        <Button size="small" onPress={open}>
          Create workspace
        </Button>
      </PageActions>
      <CreateWorkspaceDialog isOpen={isOpen} onClose={close} onCreated={onCreated} />
    </>
  );
}
