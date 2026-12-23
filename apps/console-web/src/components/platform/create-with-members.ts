import type { Person } from '../../api/feature-flags';
import { addMember } from '../../api/members';
import { createWorkspace, type NewWorkspace } from '../../api/platform-workspaces';
import type { Workspace, WorkspaceRole } from '../../api/workspaces';

/** Someone picked for a new workspace, with the role they get. */
export interface NewMember {
  readonly person: Person;
  readonly role: WorkspaceRole;
}

export interface CreateRequest {
  readonly details: Omit<NewWorkspace, 'firstAdminPrincipalId'>;
  readonly firstAdmin: Person;
  readonly others: readonly NewMember[];
}

/** A created workspace, and the people whose access isn't in place: saved but not yet applied, or not added. */
export interface CreateOutcome {
  readonly workspace: Workspace;
  readonly pending: readonly string[];
  readonly notAdded: readonly string[];
}

/** Splits the people picked into the first admin, whom core-api needs to create the workspace, and everyone else. */
export function splitFirstAdmin(members: readonly NewMember[]): { firstAdmin?: Person; others: NewMember[] } {
  const first = members.find(({ role }) => role === 'admin');
  return { firstAdmin: first?.person, others: members.filter((member) => member !== first) };
}

async function addPerson(workspaceId: string, { person, role }: NewMember): Promise<'added' | 'pending' | 'failed'> {
  try {
    const { member } = await addMember(workspaceId, person.principalId, role);
    return member?.pending ? 'pending' : 'added';
  } catch {
    // The workspace exists, so the create stands: the page names whoever wasn't added.
    return 'failed';
  }
}

/**
 * Creates the workspace with its first admin, then adds everyone else as a member. Only the create itself can reject.
 * The adds run one after another: each takes the workspace's role lock, and core-api refuses one that finds it held.
 */
export async function createWithMembers({ details, firstAdmin, others }: CreateRequest): Promise<CreateOutcome> {
  const created = await createWorkspace({ ...details, firstAdminPrincipalId: firstAdmin.principalId });
  const pending = created.firstAdminAccess === 'pending' ? [firstAdmin.displayName] : [];
  const notAdded: string[] = [];
  for (const other of others) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time, for the lock
    const answer = await addPerson(created.workspace.id, other);
    if (answer === 'pending') pending.push(other.person.displayName);
    if (answer === 'failed') notAdded.push(other.person.displayName);
  }
  return { workspace: created.workspace, pending, notAdded };
}
