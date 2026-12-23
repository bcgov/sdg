import { BadRequestException } from '@nestjs/common';
import { principals, roleAssignmentEvents, workspaceEvents, workspaces } from '@repo/database';
import { eq, inArray, sql, type SQL } from 'drizzle-orm';

import { shownEvents, toRoleEventView, workspaceOfEvent } from '../authz/role-history.query.js';
import type { Database } from '../database/database.module.js';
import { toWorkspaceEventView } from './workspace-events.js';
import type { ActivityItem, ActivityPage, ActivityQuery } from './workspaces.schemas.js';

/**
 * A workspace's Activity: its own events merged with the role changes on `workspace:<id>`, newest first, as one
 * cursor list. The two histories have their own ids, so items are ordered by time, then source (a role change after
 * a workspace event of the same instant, as when a workspace and its first admin are created together), then id, and
 * a cursor is that triple, opaque to clients. Role changes come from the object's index by time
 * (`role_assignment_events_object_created_at_idx`), leaving out `abandoned` rows as Role History does.
 */

/** Where an item comes from; the number orders two items of the same instant. */
const SOURCES = { workspace: 0, role: 1 } as const;
type Source = keyof typeof SOURCES;

interface Key {
  source: Source;
  id: number;
  /** `created_at` in UTC with microseconds, as Postgres holds it. */
  at: string;
}

const encode = ({ source, id, at }: Key): string => Buffer.from(`${at}|${SOURCES[source]}|${id}`).toString('base64url');

function decode(cursor: string): { at: string; rank: number; id: number } {
  const [at = '', rank = '', id = ''] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}$/.test(at) || !/^[01]$/.test(rank) || !/^\d+$/.test(id)) {
    throw new BadRequestException('Malformed activity cursor');
  }
  return { at, rank: Number(rank), id: Number(id) };
}

/** Items strictly older (`<`) or newer (`>`) than the cursor. */
function beyond(cursor: string, direction: '<' | '>'): SQL {
  const { at, rank, id } = decode(cursor);
  const position = sql`(${at}::timestamp at time zone 'UTC', ${rank}::int, ${id}::bigint)`;
  return sql`(at, rank, id) ${sql.raw(direction)} ${position}`;
}

/** Up to `limit` keys of the workspace's merged history, in the order asked. */
async function readKeys(
  db: Database,
  workspaceId: string,
  where: SQL | undefined,
  order: 'asc' | 'desc',
  limit: number,
): Promise<Key[]> {
  const result = await db.execute<{ source: Source; id: string | number; at: string }>(sql`
    select source, id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') as at from (
      select 'workspace' as source, ${SOURCES.workspace}::int as rank, id, created_at as at
        from ${workspaceEvents} where ${workspaceEvents.workspaceId} = ${workspaceId}
      union all
      select 'role', ${SOURCES.role}::int, id, created_at
        from ${roleAssignmentEvents}
        where ${roleAssignmentEvents.objectType} = 'workspace' and ${roleAssignmentEvents.objectId} = ${workspaceId}
          and ${shownEvents}
    ) activity
    ${where === undefined ? sql`` : sql`where ${where}`}
    order by at ${sql.raw(order)}, rank ${sql.raw(order)}, id ${sql.raw(order)}
    limit ${limit}`);
  return result.rows.map((row) => ({ source: row.source, id: Number(row.id), at: row.at }));
}

/** The keys' items, in the keys' order. */
async function itemsOf(db: Database, keys: Key[]): Promise<ActivityItem[]> {
  const idsOf = (source: Source) => keys.filter((key) => key.source === source).map(({ id }) => id);
  const [workspaceIds, roleIds] = [idsOf('workspace'), idsOf('role')];
  const [workspaceRows, roleRows] = await Promise.all([
    workspaceIds.length === 0 ? [] : db.select().from(workspaceEvents).where(inArray(workspaceEvents.id, workspaceIds)),
    roleIds.length === 0
      ? []
      : db
          .select({ event: roleAssignmentEvents, subjectName: principals.displayName, workspaceName: workspaces.name })
          .from(roleAssignmentEvents)
          .leftJoin(principals, eq(principals.id, roleAssignmentEvents.subjectPrincipalId))
          .leftJoin(workspaces, workspaceOfEvent)
          .where(inArray(roleAssignmentEvents.id, roleIds)),
  ]);
  const workspaceById = new Map(workspaceRows.map((row) => [row.id, row]));
  const roleById = new Map(roleRows.map((row) => [row.event.id, row]));
  return keys.flatMap((key): ActivityItem[] => {
    const cursor = encode(key);
    if (key.source === 'workspace') {
      const row = workspaceById.get(key.id);
      return row ? [{ source: 'workspace', cursor, event: toWorkspaceEventView(row) }] : [];
    }
    const row = roleById.get(key.id);
    return row
      ? [{ source: 'role', cursor, event: toRoleEventView(row.event, row.subjectName, row.workspaceName) }]
      : [];
  });
}

/** Whether the workspace has an activity item on that side of `key`. */
const hasBeyond = async (db: Database, workspaceId: string, key: Key, side: '<' | '>'): Promise<boolean> =>
  (await readKeys(db, workspaceId, beyond(encode(key), side), 'desc', 1)).length > 0;

/** The page of items newer than `after`; null when that reaches the newest, which the newest page answers. */
async function readNewer(
  db: Database,
  workspaceId: string,
  after: string,
  limit: number,
): Promise<ActivityPage | null> {
  const newer = await readKeys(db, workspaceId, beyond(after, '>'), 'asc', limit + 1);
  if (newer.length <= limit) return null;
  const keys = newer.slice(0, limit).toReversed();
  const oldest = keys.at(-1);
  const older = oldest !== undefined && (await hasBeyond(db, workspaceId, oldest, '<')) ? encode(oldest) : null;
  return { items: await itemsOf(db, keys), older, newer: keys[0] ? encode(keys[0]) : null };
}

/**
 * One page of the workspace's Activity, newest first, as `readRoleHistory` pages the role history: `before` reads
 * older items, `after` newer, and an `after` read that reaches the newest answers the newest page.
 */
export async function readWorkspaceActivity(
  db: Database,
  workspaceId: string,
  { limit, before, after }: ActivityQuery,
): Promise<ActivityPage> {
  const newerPage = after === undefined ? null : await readNewer(db, workspaceId, after, limit);
  if (newerPage) return newerPage;
  const page = await readKeys(
    db,
    workspaceId,
    before === undefined ? undefined : beyond(before, '<'),
    'desc',
    limit + 1,
  );
  const keys = page.slice(0, limit);
  const newest = keys[0];
  if (newest === undefined) return { items: [], older: null, newer: null };
  const newer = before !== undefined && (await hasBeyond(db, workspaceId, newest, '>')) ? encode(newest) : null;
  const oldest = keys.at(-1);
  const older = page.length > limit && oldest !== undefined ? encode(oldest) : null;
  return { items: await itemsOf(db, keys), older, newer };
}
