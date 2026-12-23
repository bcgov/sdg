import { Text } from '@repo/design-system/components/text';
import { useCallback, useState } from 'react';

import type { ConsoleService } from '../../api/services';
import { ConfirmDialog } from '../confirm-dialog';
import { MoveDialog } from './move-dialog';
import { ReturnDialog } from './return-dialog';
import type { ServiceCommand } from './service-commands';
import type { AskedKind, Asking, ServiceActions } from './use-service-actions';

type ConfirmedKind = Exclude<AskedKind, 'return' | 'move'>;

interface Copy {
  readonly title: (name: string) => string;
  readonly action: string;
  readonly body: (service: ConsoleService) => string;
  readonly destructive: boolean;
}

const COPY: Readonly<Record<ConfirmedKind, Copy>> = {
  publish: {
    title: (name) => `Publish ${name}?`,
    action: 'Publish',
    body: ({ status }) =>
      status === 'published'
        ? 'Residents will see the draft on the portal right away, in place of the published version.'
        : 'Residents will be able to find and read this guide on the portal right away.',
    destructive: false,
  },
  unpublish: {
    title: (name) => `Unpublish ${name}?`,
    action: 'Unpublish',
    body: () =>
      'Residents won’t be able to find or read this guide on the portal. It stays in this workspace, where it can be published again.',
    destructive: true,
  },
  discard: {
    title: (name) => `Discard the draft of ${name}?`,
    action: 'Discard draft',
    body: () => 'Everything changed in the draft is lost. The published version stays as it is.',
    destructive: true,
  },
  delete: {
    title: (name) => `Delete ${name}?`,
    action: 'Delete',
    body: () => 'The service and everything written for it are deleted for good. This can’t be undone.',
    destructive: true,
  },
};

interface Confirming extends Asking {
  readonly kind: ConfirmedKind;
}
const isConfirming = (asking: Asking | null): asking is Confirming => asking !== null && asking.kind in COPY;

/** The command a confirmation sends, or null for one on a draft that wasn't there. */
function commandOf({ kind, at }: Confirming): ServiceCommand | null {
  if (kind === 'unpublish' || kind === 'delete') return { kind };
  return at && { kind, at };
}

interface ServiceDialogsProps {
  service: ConsoleService;
  actions: ServiceActions;
}

/** Confirms Publish, Unpublish, Discard draft or Delete, keeping the last one's text while the dialog closes. */
function ServiceConfirmDialog({ service, actions }: Readonly<ServiceDialogsProps>) {
  const { asking, confirm, close, running } = actions;
  const confirming = isConfirming(asking) ? asking : null;
  const [shown, setShown] = useState(confirming);
  if (confirming !== null && confirming !== shown) setShown(confirming);
  const send = useCallback(() => {
    const command = confirming && commandOf(confirming);
    if (command) confirm(command);
  }, [confirming, confirm]);
  if (!shown) return null;
  const { title, action, body, destructive } = COPY[shown.kind];
  return (
    <ConfirmDialog
      isOpen={confirming !== null}
      title={title(shown.name)}
      confirmLabel={action}
      isPending={running !== null}
      onConfirm={send}
      onCancel={close}
      destructive={destructive}
    >
      <Text elementType="p">{body(service)}</Text>
    </ConfirmDialog>
  );
}

/** The dialogs the header's buttons open. */
export function ServiceDialogs({ service, actions }: Readonly<ServiceDialogsProps>) {
  return (
    <>
      <ServiceConfirmDialog service={service} actions={actions} />
      <ReturnDialog actions={actions} />
      <MoveDialog workspaceId={service.workspaceId} actions={actions} />
    </>
  );
}
