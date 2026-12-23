import { ApiError, apiErrorKind } from '../../api/http';
import {
  type ConsoleService,
  deleteService,
  discardDraft,
  postServiceStep,
  type ServiceStep,
  type ServiceVersion,
  type VersionRef,
} from '../../api/services';
import { changeFailure } from '../platform/labels';
import type { Notice } from '../service-clients/notice';

/** What someone can do to a service. Those on the open version name it as they read it (`at`). */
export type ServiceCommand =
  | { readonly kind: 'submit' | 'withdraw' | 'publish' | 'discard'; readonly at: VersionRef }
  | { readonly kind: 'return'; readonly at: VersionRef; readonly comment: string }
  | { readonly kind: 'start' | 'unpublish' | 'republish' | 'delete' }
  | { readonly kind: 'move'; readonly to: { readonly id: string; readonly name: string } };
export type CommandKind = ServiceCommand['kind'];

export const refOf = ({ id, revision }: ServiceVersion): VersionRef => ({ versionId: id, revision });

/** Sends the command; answers the service as it then is, or null once it is deleted. */
export async function sendCommand(
  workspaceId: string,
  serviceId: string,
  command: ServiceCommand,
): Promise<ConsoleService | null> {
  const post = (step: ServiceStep, body?: object) => postServiceStep(workspaceId, serviceId, step, body);
  switch (command.kind) {
    case 'submit':
    case 'withdraw':
    case 'publish':
      return post(command.kind, command.at);
    case 'return':
      return post('return', { ...command.at, comment: command.comment });
    case 'discard':
      return discardDraft(workspaceId, serviceId, command.at);
    case 'start':
      return post('draft');
    case 'move':
      return post('move', { workspaceId: command.to.id });
    case 'delete':
      await deleteService(workspaceId, serviceId);
      return null;
    default:
      return post(command.kind);
  }
}

/** The confirmation a command leaves; none for a new draft, whose form opens instead. */
export function doneText(command: ServiceCommand, name: string): string {
  switch (command.kind) {
    case 'submit':
      return `Submitted ${name} for review.`;
    case 'withdraw':
      return `Withdrew ${name} from review.`;
    case 'return':
      return `Returned ${name} with your comment.`;
    case 'publish':
      return `Published ${name}.`;
    case 'republish':
      return `Published ${name} again.`;
    case 'unpublish':
      return `Unpublished ${name}.`;
    case 'discard':
      return `Discarded the draft of ${name}.`;
    case 'delete':
      return `Deleted ${name}.`;
    case 'move':
      return `Moved ${name} to ${command.to.name}.`;
    default:
      return '';
  }
}

/** Why a command was refused: the sections an incomplete draft still needs, or a notice. */
export type CommandFailure =
  | { readonly kind: 'incomplete'; readonly missing: readonly string[] }
  | { readonly kind: 'notice'; readonly notice: Notice };

const warning = (title: string, description: string): CommandFailure => ({
  kind: 'notice',
  notice: { variant: 'warning', title, description },
});

/** The failure to show, or null when the app has already left the page (a 401 or an ejecting 403). */
export function commandFailure(error: unknown, name: string, retry: () => void): CommandFailure | null {
  const { reason, missing, reasons = [] } = error instanceof ApiError ? error : {};
  if (reason === 'service-incomplete' && missing) return { kind: 'incomplete', missing };
  if (reason === 'draft-changed') {
    return warning(
      `Someone changed ${name}`,
      'Nothing was done. This page now shows the latest version: read it before you try again.',
    );
  }
  if (reason === 'draft-exists') {
    return warning('There is already a draft', 'Someone else started one. This page now shows it.');
  }
  if (reason === 'destination-archived') {
    return warning(`${name} was not moved`, 'That workspace has been archived. Choose another one.');
  }
  const kind = apiErrorKind(error);
  if (kind === 'conflict' || kind === 'invalid') return warning(`${name} was not changed`, reasons.join(' '));
  const notice = changeFailure(error, name, retry);
  return notice && { kind: 'notice', notice };
}
