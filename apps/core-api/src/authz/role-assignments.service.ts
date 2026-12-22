import { setTimeout as sleep } from 'node:timers/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { roleAssignmentEvents, type RoleAssignmentAction, type RoleAssignmentEvent } from '@repo/database';
import { eq } from 'drizzle-orm';

import { InjectDatabase, type Database } from '../database/database.module.js';
import { AUTHZ_CLIENT } from './authz-client.token.js';
import type { AuthzClient } from './openfga.client.js';
import {
  pendingRows,
  recordPending,
  settle,
  settledAs,
  settleStale,
  subjectOf,
  type RoleChange,
} from './role-assignment-records.js';
import { hasAppliedGrant, toRoleEventView, type RoleEventView } from './role-history.query.js';
import { lockRoleChange, roleLockKey } from './role-locks.js';
import {
  holderFilter,
  holdersFilter,
  objectOf,
  principalIdOf,
  CUTOVER_ROLE_NAMES,
  ROLES,
  roleTuple,
  type RoleName,
} from './roles.js';

export type RoleRefusal = 'self-revoke' | 'last-admin' | 'not-console-principal';

/**
 * `changed`: applied, with its history event. `unchanged`: already as asked, no row (R15). `in-progress`: another change
 * to the same key is still pending (KTD8). `refused`: a rule refused it, no row and no OpenFGA write. `not-found`: no
 * such principal. `failed`: OpenFGA refused the write, row `failed`. `unavailable`: OpenFGA couldn't be read, or the
 * write's outcome is still unknown (row left `pending`).
 */
export type RoleChangeResult =
  | { outcome: 'changed'; event: RoleEventView }
  | { outcome: 'unchanged' }
  | { outcome: 'in-progress' }
  | { outcome: 'refused'; reason: RoleRefusal }
  | { outcome: 'not-found' }
  | { outcome: 'failed' }
  | { outcome: 'unavailable' };

/** How long a change waits for an in-flight one to settle before answering `in-progress` (KTD8). */
export const IN_FLIGHT_WAIT_MS = 2000;
const IN_FLIGHT_POLL_MS = 100;

export type { RoleActor, RoleChange } from './role-assignment-records.js';

type Prepared =
  | { kind: 'done'; result: RoleChangeResult }
  | { kind: 'in-flight'; eventId: number }
  | { kind: 'recorded'; event: RoleAssignmentEvent; subjectName: string };

/**
 * Grants and revokes roles history-first (KTD7): under the KTD8 advisory lock, read OpenFGA and record a `pending`
 * row; then, outside the transaction, write OpenFGA and settle the row. No OpenFGA change is made without its row.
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

  /** The principal ids holding the role now, from OpenFGA. */
  async holders(role: RoleName): Promise<{ status: 'ok'; principalIds: string[] } | { status: 'unavailable' }> {
    const read = await this.client.read(holdersFilter(role));
    if (read.status !== 'ok') return read;
    return { status: 'ok', principalIds: read.tuples.flatMap(({ user }) => principalIdOf(user) ?? []) };
  }

  /** The cutover roles one person holds now, from OpenFGA (R18). */
  async rolesOf(principalId: string): Promise<{ status: 'ok'; roles: RoleName[] } | { status: 'unavailable' }> {
    const reads = await Promise.all(
      CUTOVER_ROLE_NAMES.map(async (role) => ({ role, read: await this.client.read(holderFilter(role, principalId)) })),
    );
    const roles: RoleName[] = [];
    for (const { role, read } of reads) {
      if (read.status !== 'ok') return { status: 'unavailable' };
      if (read.tuples.length > 0) roles.push(role);
    }
    return { status: 'ok', roles };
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
    return this.apply(prepared.event, prepared.subjectName, change);
  }

  /** KTD7 step 1: lock, refuse or settle what blocks the change, read OpenFGA once (no retry), record `pending`. */
  private prepare(action: RoleAssignmentAction, change: RoleChange): Promise<Prepared> {
    const { role, principalId } = change;
    return this.db.transaction(async (tx): Promise<Prepared> => {
      await lockRoleChange(tx, roleLockKey(role, principalId));
      const subject = await subjectOf(tx, principalId);
      if (!subject) return { kind: 'done', result: { outcome: 'not-found' } };
      if (action === 'grant' && ROLES[role].consoleOnly && !subject.console) {
        return { kind: 'done', result: { outcome: 'refused', reason: 'not-console-principal' } };
      }
      const pending = await pendingRows(tx, role, principalId);
      const inFlight = pending.find((row) => row.fresh);
      if (inFlight) return { kind: 'in-flight', eventId: inFlight.id };

      const filter = ROLES[role].lockScope === 'role' ? holdersFilter(role) : holderFilter(role, principalId);
      const read = await this.client.read(filter, { retry: false });
      if (read.status !== 'ok') return { kind: 'done', result: { outcome: 'unavailable' } };
      const holders = new Set(read.tuples.flatMap(({ user }) => principalIdOf(user) ?? []));
      await settleStale(tx, pending, holders);

      if ((action === 'grant') === holders.has(principalId)) return { kind: 'done', result: { outcome: 'unchanged' } };
      if (action === 'revoke' && ROLES[role].keepsHolder && holders.size <= 1) {
        return { kind: 'done', result: { outcome: 'refused', reason: 'last-admin' } };
      }
      const event = await recordPending(tx, action, change);
      return { kind: 'recorded', event, subjectName: subject.name };
    });
  }

  /** KTD7 steps 2 and 3, outside any transaction: write OpenFGA, then settle the row from its answer or a re-read. */
  private async apply(event: RoleAssignmentEvent, subjectName: string, change: RoleChange): Promise<RoleChangeResult> {
    const tuple = roleTuple(change.role, change.principalId);
    const written = await this.client.write(event.action === 'grant' ? { writes: [tuple] } : { deletes: [tuple] });
    let status: 'applied' | 'failed' | 'pending' = written === 'applied' ? 'applied' : 'failed';
    if (written === 'unknown') {
      // A re-read showing the change confirms it, but one not showing it may only have beaten a write still in
      // flight: that row stays pending until settleStale reads it again once it is no longer fresh.
      const read = await this.client.read(holderFilter(change.role, change.principalId));
      const landed = read.status === 'ok' && settledAs(event.action, read.tuples.length > 0) === 'applied';
      status = landed ? 'applied' : 'pending';
    }
    if (status === 'pending') {
      this.logger.error({
        msg: 'Role change left unconfirmed: OpenFGA did not confirm the write',
        eventId: event.id,
        subject: change.principalId,
        role: ROLES[change.role].relation,
        object: objectOf(change.role),
        requestId: change.requestId,
      });
      return { outcome: 'unavailable' };
    }
    const [settled] = await settle(this.db, [event.id], status);
    // A write that never reached OpenFGA changed nothing: the row is failed, but the caller hears unavailable (503).
    if (status === 'failed') return { outcome: written === 'unavailable' ? 'unavailable' : 'failed' };
    return { outcome: 'changed', event: toRoleEventView(settled ?? { ...event, status }, subjectName) };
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
