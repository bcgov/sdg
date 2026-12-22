import type {
  AuthzClient,
  CallOptions,
  CheckResult,
  ReadResult,
  TupleChanges,
  TupleFilter,
  TupleKey,
  WriteResult,
} from '../openfga.client.js';
import { ACCESS_RELATION, ROLE_NAMES, ROLES } from '../roles.js';

/**
 * How the next write answers: `refused` changes nothing; `lost` times out without landing; `landed` lands but answers
 * as if it timed out. Both of the last two answer `unknown`, as the real client does.
 */
export type FakeWriteBehaviour = 'refused' | 'lost' | 'landed';

export interface FakeAuthzCall {
  operation: 'check' | 'read' | 'write';
  argument: TupleKey | TupleFilter | TupleChanges;
  options?: CallOptions;
}

const keyOf = ({ user, relation, object }: TupleKey): string => `${object}#${relation}@${user}`;

/** The role relation `can_access` derives from on an object, as the model defines it (KTD4). */
function grantingRelation(object: string): string | undefined {
  return ROLE_NAMES.map((name) => ROLES[name]).find((role) => `${role.objectType}:${role.objectId}` === object)
    ?.relation;
}

function matches(tuple: TupleKey, { object, relation, user }: TupleFilter): boolean {
  const objectMatches = object.endsWith(':') ? tuple.object.startsWith(object) : tuple.object === object;
  return (
    objectMatches && (relation === undefined || tuple.relation === relation) && (user ?? tuple.user) === tuple.user
  );
}

/**
 * An in-memory `AuthzClient` for tests (KTD15): holds tuples, evaluates `can_access` from the role relations, and can
 * be made unavailable or given scripted write and read failures. Records every call.
 */
export class FakeAuthzClient implements AuthzClient {
  /** When false, every call answers unavailable (`unknown` for writes) and changes nothing. */
  available = true;
  readonly calls: FakeAuthzCall[] = [];
  private readonly tuples = new Map<string, TupleKey>();
  private readonly writeBehaviours: FakeWriteBehaviour[] = [];
  private failingReads = 0;

  /** Seeds a tuple without a call being recorded. */
  add(tuple: TupleKey): void {
    this.tuples.set(keyOf(tuple), tuple);
  }

  has(tuple: TupleKey): boolean {
    return this.tuples.has(keyOf(tuple));
  }

  /** The next writes answer as given, in order. */
  queueWrites(...behaviours: FakeWriteBehaviour[]): void {
    this.writeBehaviours.push(...behaviours);
  }

  /** The next `count` reads answer unavailable. */
  failReads(count: number): void {
    this.failingReads += count;
  }

  check(tuple: TupleKey, options?: CallOptions): Promise<CheckResult> {
    this.calls.push({ operation: 'check', argument: tuple, options });
    if (!this.available) return Promise.resolve('unavailable');
    const relation = tuple.relation === ACCESS_RELATION ? grantingRelation(tuple.object) : tuple.relation;
    const held = relation !== undefined && this.has({ ...tuple, relation });
    return Promise.resolve(held ? 'allowed' : 'denied');
  }

  read(filter: TupleFilter, options?: CallOptions): Promise<ReadResult> {
    this.calls.push({ operation: 'read', argument: filter, options });
    if (!this.available || this.failingReads > 0) {
      this.failingReads = Math.max(0, this.failingReads - 1);
      return Promise.resolve({ status: 'unavailable' });
    }
    return Promise.resolve({ status: 'ok', tuples: [...this.tuples.values()].filter((t) => matches(t, filter)) });
  }

  write(changes: TupleChanges): Promise<WriteResult> {
    this.calls.push({ operation: 'write', argument: changes });
    if (!this.available) return Promise.resolve('unknown');
    const behaviour = this.writeBehaviours.shift();
    if (behaviour === 'refused') return Promise.resolve('refused');
    if (behaviour === 'lost') return Promise.resolve('unknown');
    for (const tuple of changes.writes ?? []) this.add(tuple);
    for (const tuple of changes.deletes ?? []) this.tuples.delete(keyOf(tuple));
    return Promise.resolve(behaviour === 'landed' ? 'unknown' : 'applied');
  }
}
