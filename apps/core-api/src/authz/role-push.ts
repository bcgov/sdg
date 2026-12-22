import type { AuthzClient, TupleChanges, TupleFilter, TupleKey } from './openfga.client.js';
import {
  isWorkspaceRole,
  targetObject,
  targetTuple,
  userOf,
  WORKSPACE_ROLE_NAMES,
  type RoleName,
  type RoleTarget,
} from './roles.js';

/**
 * What a push makes OpenFGA hold (KTD2): the target's saved role on its object (`held`, null when none), as the
 * roles that share it. For a global role that is the role alone; for a workspace role, all three workspace roles,
 * since a member holds one at most (R17).
 */
export interface PushTarget extends RoleTarget {
  held: RoleName | null;
}

/** The roles a push for the target covers: the global role itself, or every workspace role on the workspace. */
const coveredRoles = (role: RoleName): readonly RoleName[] => (isWorkspaceRole(role) ? WORKSPACE_ROLE_NAMES : [role]);

/**
 * The person's current tuples on the object, as one change: the held role written and every other covered role
 * deleted. Pushing current state rather than the change means a late or repeated push can't replay a stale one.
 */
export function currentTuples(target: PushTarget): TupleChanges {
  const tuple = (role: RoleName): TupleKey => targetTuple({ ...target, role });
  const others = coveredRoles(target.role).filter((role) => role !== target.held);
  return {
    ...(target.held === null ? {} : { writes: [tuple(target.held)] }),
    ...(others.length ? { deletes: others.map(tuple) } : {}),
  };
}

/** The read that shows what OpenFGA holds of a push: the person's tuples on the workspace, or their one role tuple. */
export function readBackFilter(target: RoleTarget): TupleFilter {
  if (isWorkspaceRole(target.role)) {
    return { object: targetObject(target), user: userOf(target.principalId) };
  }
  return targetTuple(target);
}

const keyOf = ({ user, relation, object }: TupleKey): string => `${object}#${relation}@${user}`;

/** Whether OpenFGA's tuples show the change: every write present and every delete gone. */
export function landed(tuples: readonly TupleKey[], { writes = [], deletes = [] }: TupleChanges): boolean {
  const held = new Set(tuples.map(keyOf));
  return writes.every((tuple) => held.has(keyOf(tuple))) && deletes.every((tuple) => !held.has(keyOf(tuple)));
}

/**
 * `applied`: OpenFGA holds the pushed state. `refused`: OpenFGA answered 4xx, nothing changed. `unreached`: nothing
 * was sent (no store ids). `unconfirmed`: the write's outcome is unknown and a re-read didn't show it, so it may still
 * land: its history row stays pending until it is settled from OpenFGA after the fresh window.
 */
export type PushResult = 'applied' | 'refused' | 'unreached' | 'unconfirmed';

/** Writes the target's current tuples, re-reading once when the write's outcome is unknown. */
export async function pushCurrent(client: AuthzClient, target: PushTarget): Promise<PushResult> {
  const changes = currentTuples(target);
  const written = await client.write(changes);
  if (written === 'applied') return 'applied';
  if (written === 'refused') return 'refused';
  if (written === 'unavailable') return 'unreached';
  const read = await client.read(readBackFilter(target));
  return read.status === 'ok' && landed(read.tuples, changes) ? 'applied' : 'unconfirmed';
}
