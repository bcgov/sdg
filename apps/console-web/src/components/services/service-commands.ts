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
  | { readonly kind: 'submit' | 'withdraw' | 'publish' | 'discard' | 'delete'; readonly at: VersionRef }
  | { readonly kind: 'return'; readonly at: VersionRef; readonly comment: string }
  | { readonly kind: 'start' | 'unpublish' | 'republish' }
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
      await deleteService(workspaceId, serviceId, command.at);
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

/** What each of core-api's 409 reasons means here, for the service `name`. */
const CONFLICTS: Readonly<Record<string, (name: string) => CommandFailure>> = {
  'draft-changed': (name) =>
    warning(
      `Someone changed ${name}`,
      'Nothing was done. This page now shows the latest version: read it before you try again.',
    ),
  'draft-exists': () => warning('There is already a draft', 'Someone else started one. This page now shows it.'),
  'service-not-in-review': (name) =>
    warning(
      `${name} is no longer in review`,
      'Someone already withdrew or returned it. This page now shows the latest version.',
    ),
  'not-publishable': (name) =>
    warning(`${name} has no published version`, 'It was never published, so there is nothing to publish again.'),
  'destination-archived': (name) =>
    warning(`${name} was not moved`, 'That workspace has been archived. Choose another one.'),
};

/** The failure to show, or null when the app has already left the page (a 401 or an ejecting 403). */
export function commandFailure(error: unknown, name: string, retry: () => void): CommandFailure | null {
  const { reason = '', missing, reasons = [] } = error instanceof ApiError ? error : {};
  if (reason === 'service-incomplete' && missing) return { kind: 'incomplete', missing };
  const conflict = CONFLICTS[reason];
  if (conflict) return conflict(name);
  const kind = apiErrorKind(error);
  if (kind === 'conflict' || kind === 'invalid') return warning(`${name} was not changed`, reasons.join(' '));
  const notice = changeFailure(error, name, retry);
  return notice && { kind: 'notice', notice };
}
