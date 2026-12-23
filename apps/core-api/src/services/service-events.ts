import { serviceEvents, type LocalizedText, type NewServiceEvent, type ServiceEventKind } from '@repo/database';

import type { Transaction } from '../authz/role-locks.js';
import type { WorkspaceActor } from '../workspaces/workspace-events.js';

/** The service a step was taken on, with the name it had and the version concerned, if one is left. */
export interface ServiceEventSubject {
  serviceId: string;
  versionId: string | null;
  name: LocalizedText;
}

/** Who took the step: a signed-in person, or the operator running the import command, who has no principal. */
export type ServiceEventActor = WorkspaceActor | { operator: string };

/** What some kinds add: who last saved what was published, why, and the workspaces of a move. */
export type ServiceEventDetails = Pick<
  NewServiceEvent,
  'authorPrincipalId' | 'authorName' | 'reason' | 'before' | 'after'
>;

/** Records a step, in the transaction that made it (R22). */
export async function recordServiceEvent(
  tx: Transaction,
  kind: ServiceEventKind,
  { serviceId, versionId, name }: ServiceEventSubject,
  actor: ServiceEventActor,
  details: ServiceEventDetails = {},
): Promise<void> {
  const by =
    'operator' in actor
      ? { actorKind: 'bootstrap' as const, actorName: actor.operator }
      : { actorKind: 'principal' as const, actorPrincipalId: actor.principalId, actorName: actor.name };
  await tx.insert(serviceEvents).values({ serviceId, versionId, kind, serviceName: name.en, ...by, ...details });
}
