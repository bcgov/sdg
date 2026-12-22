import { Button } from '@repo/design-system/components/button';
import { Heading } from '@repo/design-system/components/heading';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { useCallback, useMemo, useState } from 'react';

import type { PersonDetail } from '../../api/people';
import { ChangeDialog } from './change-dialog';
import type { ChangeAction, Outcome } from './change-outcome';

import flagStyles from '../feature-flags/feature-flags.module.css';

/** What the panel says, and the one change it offers, if any. */
function statusOf(person: PersonDetail): { text: string; action: ChangeAction | null } {
  const name = person.displayName;
  if (person.consoleSignedInAt === null) {
    return { text: `${name} hasn’t signed in to SDG Console, so they can’t be granted console admin.`, action: null };
  }
  if (person.roles.status === 'unavailable') {
    return { text: 'Console admin can’t be changed while authorization is unavailable.', action: null };
  }
  return person.roles.held.includes('console-admin')
    ? { text: `${name} is a console admin.`, action: 'revoke' }
    : { text: `${name} isn’t a console admin.`, action: 'grant' };
}

/**
 * A person's console admin (R7, R8): whether they hold it and the one change to make, each with a reason in a dialog.
 * Only someone who has signed in to the console can be granted it. A confirmed change shows here; the page's roles
 * and history refetch (`useAdminChange`).
 */
export function ConsoleAdminPanel({ person }: Readonly<{ person: PersonDetail }>) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [open, setOpen] = useState<ChangeAction | null>(null);
  const { text, action } = statusOf(person);
  const target = useMemo(
    () => ({ principalId: person.principalId, name: person.displayName }),
    [person.principalId, person.displayName],
  );
  const start = useCallback(() => {
    setOutcome(null);
    setOpen(action);
  }, [action]);
  const close = useCallback(() => setOpen(null), []);
  const done = useCallback((result: Outcome) => {
    setOpen(null);
    setOutcome(result);
  }, []);
  return (
    <section className={flagStyles.panel} aria-labelledby="console-admin-heading">
      <div className={flagStyles.panelHeader}>
        <Heading level={2} id="console-admin-heading">
          Console admin
        </Heading>
        {action && (
          <Button size="small" variant={action === 'revoke' ? 'secondary' : 'primary'} onPress={start}>
            {action === 'grant' ? 'Grant console admin' : 'Revoke console admin'}
          </Button>
        )}
      </div>
      <output className={flagStyles.status} aria-label="Console admin updates">
        {outcome && <InlineAlert variant={outcome.variant} description={outcome.text} />}
      </output>
      <Text elementType="p">{text}</Text>
      {/* One dialog per action, so a dialog closing after its change keeps its own title. */}
      <ChangeDialog action="grant" target={target} isOpen={open === 'grant'} onClose={close} onDone={done} />
      <ChangeDialog action="revoke" target={target} isOpen={open === 'revoke'} onClose={close} onDone={done} />
    </section>
  );
}
