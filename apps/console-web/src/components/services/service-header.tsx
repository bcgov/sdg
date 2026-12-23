import { Button } from '@repo/design-system/components/button';
import { useId, useMemo } from 'react';

import type { ConsoleService } from '../../api/services';
import { Link } from '../link';
import { DetailHeading } from '../page-header';
import type { WorkspaceAccess } from '../workspace/use-workspace-access';
import { openStateOf } from './labels';
import type { CommandKind } from './service-commands';
import { StateBadges } from './state-badges';
import type { ServiceActions } from './use-service-actions';

import styles from '../platform/platform.module.css';

/** What the caller may do here: write, review and publish, or move. */
export type ServicePermissions = Pick<WorkspaceAccess, 'canEdit' | 'canManage' | 'canMove'>;

interface ServiceButton {
  readonly kind: CommandKind;
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary';
  readonly danger?: boolean;
}

/** The buttons for a service with an open version: to finish it, review it or publish it. */
function openButtons(
  { open }: ConsoleService,
  { canEdit, canManage }: ServicePermissions,
  { submit, withdraw, ask }: ServiceActions,
): readonly (readonly [boolean, ServiceButton])[] {
  const isDraft = open?.state === 'draft';
  const inReview = open?.state === 'in_review';
  const submitVariant = canManage ? 'secondary' : 'primary';
  return [
    [
      canEdit && isDraft,
      { kind: 'submit', label: 'Submit for review', onPress: () => submit(), variant: submitVariant },
    ],
    [canEdit && inReview, { kind: 'withdraw', label: 'Withdraw', onPress: () => withdraw() }],
    [canManage && inReview, { kind: 'return', label: 'Return', onPress: () => ask('return') }],
    [
      canManage && open !== null,
      { kind: 'publish', label: 'Publish', onPress: () => ask('publish'), variant: 'primary' },
    ],
  ];
}

/** Every button for this state and role: most used first, the ones that take something away last. */
function buttonsFor(
  service: ConsoleService,
  permissions: ServicePermissions,
  actions: ServiceActions,
): readonly ServiceButton[] {
  const { open, published, status, deletable } = service;
  const { canEdit, canManage, canMove } = permissions;
  const { ask, start, republish } = actions;
  const canDiscard = canEdit && open?.state === 'draft' && published !== null;
  const offered: readonly (readonly [boolean, ServiceButton])[] = [
    [canEdit && !open, { kind: 'start', label: 'Start a draft', onPress: start }],
    ...openButtons(service, permissions, actions),
    [
      canManage && status === 'unpublished' && published !== null,
      { kind: 'republish', label: 'Publish again', onPress: republish },
    ],
    [canMove, { kind: 'move', label: 'Move', onPress: () => ask('move') }],
    [canDiscard, { kind: 'discard', label: 'Discard draft', onPress: () => ask('discard'), danger: true }],
    [
      canManage && status === 'published',
      { kind: 'unpublish', label: 'Unpublish', onPress: () => ask('unpublish'), danger: true },
    ],
    [canEdit && deletable, { kind: 'delete', label: 'Delete', onPress: () => ask('delete'), danger: true }],
  ];
  return offered.filter(([isOffered]) => isOffered).map(([, button]) => button);
}

function EditLink({ service: { id, workspaceId } }: Readonly<{ service: ConsoleService }>) {
  const params = useMemo(() => ({ workspaceId, serviceId: id }), [workspaceId, id]);
  return (
    <Link to="/w/$workspaceId/services/$serviceId/edit" params={params} isButton buttonVariant="secondary" size="small">
      Edit
    </Link>
  );
}

interface ServiceHeaderProps {
  service: ConsoleService;
  permissions: ServicePermissions;
  actions: ServiceActions;
}

/** The service's name, its state, and what the caller can do with it. */
export function ServiceHeader({ service, permissions, actions }: Readonly<ServiceHeaderProps>) {
  const headingId = useId();
  const { running } = actions;
  return (
    <section className={styles.header} aria-labelledby={headingId}>
      <div className={styles.titleRow}>
        <DetailHeading id={headingId}>{actions.name}</DetailHeading>
        <StateBadges state={service.state} openState={openStateOf(service.open)} />
      </div>
      <div className={styles.actions}>
        {permissions.canEdit && service.open?.state === 'draft' && <EditLink service={service} />}
        {buttonsFor(service, permissions, actions).map(({ kind, label, onPress, variant = 'secondary', danger }) => (
          <Button
            key={kind}
            size="small"
            variant={variant}
            danger={danger}
            isPending={running === kind}
            isDisabled={running !== null && running !== kind}
            onPress={onPress}
          >
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
