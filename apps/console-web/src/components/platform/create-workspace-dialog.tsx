import { Button } from '@repo/design-system/components/button';
import { Form } from '@repo/design-system/components/form';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { TextArea } from '@repo/design-system/components/text-area';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback, useEffect, useState } from 'react';

import type { Person } from '../../api/feature-flags';
import type { CreatedWorkspace } from '../../api/platform-workspaces';
import { FormDialog } from '../feature-flags/form-dialog';
import { PeopleSearch } from '../feature-flags/people-search';
import { NoticeAlert } from '../service-clients/notice';
import { useCreateWorkspace } from './use-create-workspace';

import styles from './platform.module.css';

/** The longest name and description core-api accepts (R13). */
const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;

interface FirstAdminProps {
  chosen: Person | null;
  error: string | undefined;
  onChoose: (person: Person | null) => void;
}

/** The first workspace admin: anyone who has signed in to the console, found by name or email (R14, KTD18). */
function FirstAdmin({ chosen, error, onChoose }: Readonly<FirstAdminProps>) {
  const clear = useCallback(() => onChoose(null), [onChoose]);
  return (
    <fieldset className={styles.form}>
      <legend>First workspace admin</legend>
      {chosen ? (
        <div className={styles.chosen}>
          <Text elementType="p">
            First admin: {chosen.displayName}
            {chosen.email ? ` (${chosen.email})` : ''}
          </Text>
          <Button size="small" variant="secondary" onPress={clear}>
            Choose someone else
          </Button>
        </div>
      ) : (
        <PeopleSearch audience="console" onChoose={onChoose} />
      )}
      {error && <p className={styles.fieldError}>{error}</p>}
    </fieldset>
  );
}

interface CreateFormProps {
  onCreated: (created: CreatedWorkspace, firstAdmin: Person) => void;
  onPendingChange: (isPending: boolean) => void;
  onCancel: () => void;
}

/** Name, description and first admin (R13, R14). A refused create keeps what was typed and says why by the field. */
function CreateWorkspaceForm({ onCreated, onPendingChange, onCancel }: Readonly<CreateFormProps>) {
  const form = useCreateWorkspace(onCreated);
  const { values, errors, notice, isPending } = form;
  useEffect(() => onPendingChange(isPending), [isPending, onPendingChange]);
  return (
    <Form className={styles.form} validationBehavior="aria" onSubmit={form.submit}>
      <TextField
        label="Name"
        name="name"
        maxLength={NAME_MAX}
        value={values.name}
        onChange={form.changeName}
        isInvalid={errors.name !== undefined}
        errorMessage={errors.name}
      />
      <TextArea
        label="Description (optional)"
        name="description"
        maxLength={DESCRIPTION_MAX}
        value={values.description}
        onChange={form.changeDescription}
      />
      <FirstAdmin chosen={values.firstAdmin} error={errors.firstAdmin} onChoose={form.chooseAdmin} />
      {notice && <NoticeAlert notice={notice} onDismiss={form.dismiss} />}
      <div className={styles.formActions}>
        <Button type="submit" isPending={isPending}>
          Create workspace
        </Button>
        <Button variant="secondary" isDisabled={isPending} onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}

/** What the page says once a workspace is created; a pending first admin is told apart (R4). */
interface Created {
  readonly variant: 'success' | 'warning';
  readonly text: string;
}

function createdText({ workspace, firstAdminAccess }: CreatedWorkspace, firstAdmin: Person): Created {
  if (firstAdminAccess === 'applied') return { variant: 'success', text: `Created ${workspace.name}.` };
  return {
    variant: 'warning',
    text: `Created ${workspace.name}. ${firstAdmin.displayName}'s admin access is pending: they can open it once the access is confirmed, usually within a few minutes.`,
  };
}

/**
 * The Create workspace button, its dialog, and the confirmation it leaves in a polite live region (R14, R29, F2). The
 * new workspace shows in the lists, the dashboard and, for its admin, the switcher on their next page.
 */
export function CreateWorkspaceAction() {
  const [isOpen, setOpen] = useState(false);
  const [isPending, setPending] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const onCreated = useCallback((result: CreatedWorkspace, firstAdmin: Person) => {
    setOpen(false);
    setCreated(createdText(result, firstAdmin));
  }, []);
  return (
    <>
      <output className={styles.status} aria-label="Workspace updates">
        {created && <InlineAlert variant={created.variant} description={created.text} />}
      </output>
      <div className={styles.endAction}>
        <Button size="small" onPress={open}>
          Create workspace
        </Button>
      </div>
      <FormDialog title="Create a workspace" isOpen={isOpen} isPending={isPending} onClose={close}>
        <CreateWorkspaceForm onCreated={onCreated} onPendingChange={setPending} onCancel={close} />
      </FormDialog>
    </>
  );
}
