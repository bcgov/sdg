import { Text } from '@repo/design-system/components/text';
import { useMemo, useState } from 'react';

import type { RefusedService } from '../../api/http';
import { ConfirmDialog } from '../confirm-dialog';
import { Link } from '../link';
import type { StatusChange } from './use-workspace-actions';

const COPY: Readonly<Record<StatusChange, { action: string; body: (name: string) => string }>> = {
  archive: {
    action: 'Archive',
    body: (name) =>
      `No member can open ${name} once it is archived, and it leaves their switcher. Their roles are kept, and you can restore it later.`,
  },
  restore: {
    action: 'Restore',
    body: (name) => `${name}'s members can open it again, with the roles they held when it was archived.`,
  },
};

function ServiceLink({ workspaceId, service }: Readonly<{ workspaceId: string; service: RefusedService }>) {
  const params = useMemo(() => ({ workspaceId, serviceId: service.id }), [workspaceId, service.id]);
  return (
    <Link to="/w/$workspaceId/services/$serviceId" params={params}>
      {service.name}
    </Link>
  );
}

interface BlockersProps {
  name: string;
  workspaceId: string;
  services: readonly RefusedService[];
}

/** Why Archive was refused: residents can still read these services. */
function Blockers({ name, workspaceId, services }: Readonly<BlockersProps>) {
  return (
    <div role="alert">
      <Text elementType="p">{name} can’t be archived while it has published services. Unpublish or move each one:</Text>
      <ul>
        {services.map((service) => (
          <li key={service.id}>
            <ServiceLink workspaceId={workspaceId} service={service} />
          </li>
        ))}
      </ul>
    </div>
  );
}

interface StatusDialogProps {
  workspaceId: string;
  name: string;
  /** The change being confirmed; null when the dialog is closed. */
  change: StatusChange | null;
  /** The published services Archive was just refused for. */
  blockers: readonly RefusedService[] | null;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirms Archive or Restore, keeping the last change's text while the dialog closes. */
export function StatusDialog({
  workspaceId,
  name,
  change,
  blockers,
  isPending,
  onConfirm,
  onCancel,
}: Readonly<StatusDialogProps>) {
  const [shown, setShown] = useState<StatusChange>(change ?? 'archive');
  if (change !== null && change !== shown) setShown(change);
  const { action, body } = COPY[shown];
  return (
    <ConfirmDialog
      isOpen={change !== null}
      title={`${action} ${name}?`}
      confirmLabel={action}
      isPending={isPending}
      onConfirm={onConfirm}
      onCancel={onCancel}
      destructive={shown === 'archive'}
    >
      {blockers ? (
        <Blockers name={name} workspaceId={workspaceId} services={blockers} />
      ) : (
        <Text elementType="p">{body(name)}</Text>
      )}
    </ConfirmDialog>
  );
}
