import { setTimeout as sleep } from 'node:timers/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { roleAssignmentEvents, type RoleAssignmentAction, type RoleAssignmentEvent } from '@repo/database';
import { eq } from 'drizzle-orm';

import { InjectDatabase, type Database } from '../database/database.module.js';
import { AUTHZ_CLIENT } from './authz-client.token.js';
import type { AuthzClient } from './openfga.client.js';
import { pendingRows, recordPending, settle, subjectOf, type RoleChange } from './role-assignment-records.js';
import { decideUnderLock, saveDecision, type Decided } from './role-change-rules.js';
import type { RoleRefusal } from './role-decision.js';
import { hasAppliedGrant, toRoleEventView, type RoleEventView } from './role-history.query.js';
import { lockKeyOf, lockRoleChange, type Transaction } from './role-locks.js';
import { pushCurrent, type PushTarget } from './role-push.js';
import { confirmPushed, readHeld, readHolders } from './role-store.js';
import { CUTOVER_ROLE_NAMES, ROLES, targetObject, type GlobalRoleName, type RoleName } from './roles.js';

export type { RoleRefusal } from './role-decision.js';

/**
 * `changed`: saved and in OpenFGA, with its history event. `unchanged`: already as asked, no row (R15).
 * `in-progress`: another change under the same lock key is still being pushed (KTD8). `refused`: a rule refused it,
 * nothing saved. `not-found`: no such principal. `pending`: saved, OpenFGA not yet (KTD2, R4): the event is `failed`
 * when the push didn't reach OpenFGA, or still `pending` when its outcome is unknown; the sync job pushes the saved
 * state. `failed`: saved, but OpenFGA refused the push (4xx). `unavailable`: nothing saved, because OpenFGA couldn't
 * be read for a role it still holds (before cutover, KTD9).
 */
export type RoleChangeResult =
  | { outcome: 'changed'; event: RoleEventView }
  | { outcome: 'unchanged' }
  | { outcome: 'in-progress' }
  | { outcome: 'refused'; reason: RoleRefusal }
  | { outcome: 'not-found' }
  | { outcome: 'pending'; event: RoleEventView }
  | { outcome: 'failed' }
  | { outcome: 'unavailable' };

/** How long a change waits for an in-flight one to settle before answering `in-progress` (KTD8). */
export const IN_FLIGHT_WAIT_MS = 2000;
const IN_FLIGHT_POLL_MS = 100;

export type { RoleActor, RoleChange } from './role-assignment-records.js';

type Prepared =
  | { kind: 'done'; result: RoleChangeResult }
  | { kind: 'in-flight'; eventId: number }
  | { kind: 'recorded'; events: RoleAssignmentEvent[]; subjectName: string; push: PushTarget };

/** Thrown inside `grantWith`'s transaction to roll its setup back when the grant saves nothing. */
class RolledBack extends Error {
  readonly prepared: Exclude<Prepared, { kind: 'recorded' }>;

  constructor(prepared: Exclude<Prepared, { kind: 'recorded' }>) {
    super('The grant saved nothing, so its setup is rolled back');
    this.prepared = prepared;
  }
}

const resultOf = (decided: Exclude<Decided, { kind: 'proceed' }>): RoleChangeResult => {
  if (decided.kind === 'refused') return { outcome: 'refused', reason: decided.reason };
  return { outcome: decided.kind };
};

/**
 * Grants and revokes roles with the tables deciding and OpenFGA following (KTD2–KTD5): under the advisory lock, read
 * the saved roles, apply the rules, save the row and its `pending` history together; then, outside the transaction,
 * push the person's current roles on the object to OpenFGA and settle both. Nothing reaches OpenFGA unsaved.
 */
@Injectable()
export class RoleAssignmentsService {
  private readonly logger = new Logger(RoleAssignmentsService.name);
  private readonly db: Database;
  private readonly client: AuthzClient;

  constructor(@InjectDatabase() db: Database, @Inject(AUTHZ_CLIENT) client: AuthzClient) {
    this.db = db;
    this.client = client;
  }

  grant(change: RoleChange): Promise<RoleChangeResult> {
    return this.change('grant', change);
  }

  /** Revoking your own console admin is refused before anything is read (R8). */
  revoke(change: RoleChange): Promise<RoleChangeResult> {
    const { actor, role, principalId } = change;
    if (ROLES[role].keepsHolder && actor.kind === 'principal' && actor.principalId === principalId) {
      return Promise.resolve({ outcome: 'refused', reason: 'self-revoke' });
    }
    return this.change('revoke', change);
  }

  /** The principal ids holding the role now: OpenFGA's before its cutover, the tables' after (KTD9). */
  holders(role: GlobalRoleName): Promise<{ status: 'ok'; principalIds: string[] } | { status: 'unavailable' }> {
    return readHolders(this.db, this.client, role);
  }

  /** The cutover roles one person holds now, each from the same source as `holders` (R18, KTD9). */
  async rolesOf(principalId: string): Promise<{ status: 'ok'; roles: RoleName[] } | { status: 'unavailable' }> {
    const held = await Promise.all(
      CUTOVER_ROLE_NAMES.map(async (role) => ({ role, held: await readHeld(this.db, this.client, role, principalId) })),
    );
    if (held.some((entry) => entry.held === 'unavailable')) return { status: 'unavailable' };
    return { status: 'ok', roles: held.filter((entry) => entry.held === true).map((entry) => entry.role) };
  }

  /** Whether the person was ever granted the role and OpenFGA confirmed it (KTD9). */
  hasAppliedGrant(principalId: string, role: RoleName): Promise<boolean> {
    return hasAppliedGrant(this.db, principalId, role);
  }

  /** Step 1, and once more after an in-flight change settles; `in-progress` if it doesn't within the wait (KTD8). */
  private async change(action: RoleAssignmentAction, change: RoleChange): Promise<RoleChangeResult> {
    let prepared = await this.prepare(action, change);
    if (prepared.kind === 'in-flight' && (await this.waitForSettle(prepared.eventId))) {
      prepared = await this.prepare(action, change);
    }
    if (prepared.kind === 'in-flight') return { outcome: 'in-progress' };
    if (prepared.kind === 'done') return prepared.result;
    return this.apply(prepared, change);
  }

  /**
   * Runs `setup`, then a grant of the change it names, in one transaction, then pushes the grant as `grant` does (a
   * workspace and its first admin, R14). When the grant would save nothing (refused, not found, in progress), `setup`
   * is rolled back with it and only the result is answered.
   */
  async grantWith<T>(
    setup: (tx: Transaction) => Promise<T>,
    changeOf: (value: T) => RoleChange,
  ): Promise<{ value?: T; result: RoleChangeResult }> {
    let value: T | undefined;
    let change: RoleChange | undefined;
    try {
      const prepared = await this.db.transaction(async (tx) => {
        value = await setup(tx);
        change = changeOf(value);
        const done = await this.prepareIn(tx, 'grant', change);
        if (done.kind !== 'recorded') throw new RolledBack(done);
        return done;
      });
      if (change === undefined) throw new Error('A prepared grant has no change');
      return { value, result: await this.apply(prepared, change) };
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
      const { prepared } = error;
      return { result: prepared.kind === 'done' ? prepared.result : { outcome: 'in-progress' } };
    }
  }

  /** Step 1: lock, refuse or settle what blocks the change, decide from the saved roles, save and record `pending`. */
  private prepare(action: RoleAssignmentAction, change: RoleChange): Promise<Prepared> {
    return this.db.transaction((tx) => this.prepareIn(tx, action, change));
  }

  private async prepareIn(tx: Transaction, action: RoleAssignmentAction, change: RoleChange): Promise<Prepared> {
    const { role, principalId } = change;
    await lockRoleChange(tx, lockKeyOf(change));
    const subject = await subjectOf(tx, principalId);
    if (!subject) return { kind: 'done', result: { outcome: 'not-found' } };
    if (action === 'grant' && ROLES[role].consoleOnly && !subject.console) {
      return { kind: 'done', result: { outcome: 'refused', reason: 'not-console-principal' } };
    }
    const pending = await pendingRows(tx, change);
    const inFlight = pending.find((row) => row.fresh);
    if (inFlight) return { kind: 'in-flight', eventId: inFlight.id };

    const decided = await decideUnderLock(tx, this.client, action, change, pending);
    if (decided.kind !== 'proceed') return { kind: 'done', result: resultOf(decided) };
    const events: RoleAssignmentEvent[] = [];
    for (const entry of decided.history) {
      // oxlint-disable-next-line no-await-in-loop -- in order, so a role change's revoke precedes its grant.
      events.push(await recordPending(tx, entry.action, change, entry.role));
    }
    await saveDecision(tx, change, decided.held);
    return { kind: 'recorded', events, subjectName: subject.name, push: { ...change, held: decided.held } };
  }

  /** Steps 2 and 3, outside any transaction: push the current roles, then settle the history and the row together. */
  private async apply(
    prepared: Extract<Prepared, { kind: 'recorded' }>,
    change: RoleChange,
  ): Promise<RoleChangeResult> {
    const { events, subjectName, push } = prepared;
    const main = events.at(-1);
    if (!main) throw new Error('A recorded role change has no history row');
    const pushed = await pushCurrent(this.client, push);
    if (pushed === 'unconfirmed') {
      // A write that may still land keeps its history pending, so the next change under this key waits for it to
      // settle (in-progress, or settled from OpenFGA once stale) rather than racing it.
      this.logger.error({
        msg: 'Role change left unconfirmed: OpenFGA did not confirm the write',
        eventId: main.id,
        subject: change.principalId,
        role: ROLES[change.role].relation,
        object: targetObject(change),
        requestId: change.requestId,
      });
      return { outcome: 'pending', event: toRoleEventView(main, subjectName) };
    }
    const status = pushed === 'applied' ? 'applied' : 'failed';
    const settled = await this.db.transaction(async (tx) => {
      if (status === 'applied') await confirmPushed(tx, push);
      return settle(
        tx,
        events.map(({ id }) => id),
        status,
      );
    });
    const event = toRoleEventView(settled.find(({ id }) => id === main.id) ?? { ...main, status }, subjectName);
    if (pushed === 'applied') return { outcome: 'changed', event };
    return pushed === 'refused' ? { outcome: 'failed' } : { outcome: 'pending', event };
  }

  /** Polls the in-flight row until it is no longer `pending`; false when the wait runs out. */
  private async waitForSettle(eventId: number): Promise<boolean> {
    const deadline = Date.now() + IN_FLIGHT_WAIT_MS;
    while (Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop -- polling: one look at the row at a time until it settles.
      await sleep(IN_FLIGHT_POLL_MS);
      // oxlint-disable-next-line no-await-in-loop -- as above.
      const [row] = await this.db
        .select({ status: roleAssignmentEvents.status })
        .from(roleAssignmentEvents)
        .where(eq(roleAssignmentEvents.id, eventId));
      if (row?.status !== 'pending') return true;
    }
    return false;
  }
}
