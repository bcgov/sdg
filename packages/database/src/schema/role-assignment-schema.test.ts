import { is } from 'drizzle-orm';
import { CasingCache, toSnakeCase } from 'drizzle-orm/casing';
import { getTableConfig, IndexedColumn, type Index, type PgColumn } from 'drizzle-orm/pg-core';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  openfgaStore,
  ROLE_ASSIGNMENT_ACTIONS,
  ROLE_ASSIGNMENT_ACTOR_KINDS,
  ROLE_ASSIGNMENT_STATUSES,
  roleAssignmentEvents,
  type OpenfgaStore,
  type RoleAssignmentEvent,
} from './index.js';

const casing = new CasingCache('snake_case');
const byName = (columns: PgColumn[]): Map<string, PgColumn> =>
  new Map(columns.map((column) => [casing.getColumnCasing(column), column]));
const indexColumns = (index: Index | undefined): string[] =>
  (index?.config.columns ?? []).map((column) => {
    if (!is(column, IndexedColumn) || !column.name) return 'sql';
    return column.keyAsName ? toSnakeCase(column.name) : column.name;
  });

const findIndex = (config: ReturnType<typeof getTableConfig>, name: string): Index | undefined =>
  config.indexes.find((index) => index.config.name === name);

describe('role assignment schema', () => {
  describe('role_assignment_events', () => {
    const config = getTableConfig(roleAssignmentEvents);
    const columns = byName(config.columns);

    it('Should record the tuple, action, status, actor, reason and times in core, ordered by an identity id (R13)', () => {
      expect(`${config.schema}.${config.name}`).toBe('core.role_assignment_events');
      expect([...columns.keys()]).toEqual([
        'id',
        'subject_principal_id',
        'relation',
        'object_type',
        'object_id',
        'action',
        'status',
        'actor_kind',
        'actor_principal_id',
        'actor_name',
        'reason',
        'created_at',
        'settled_at',
      ]);
      expect(columns.get('id')?.generatedIdentity?.type).toBe('always');
      const required = ['subject_principal_id', 'relation', 'object_type', 'object_id', 'action', 'status'];
      for (const name of [...required, 'actor_kind', 'created_at']) expect(columns.get(name)?.notNull).toBe(true);
      for (const name of ['actor_principal_id', 'actor_name', 'reason', 'settled_at']) {
        expect(columns.get(name)?.notNull).toBe(false);
      }
      expectTypeOf<RoleAssignmentEvent['action']>().toEqualTypeOf<'grant' | 'revoke'>();
      expectTypeOf<RoleAssignmentEvent['status']>().toEqualTypeOf<'pending' | 'applied' | 'failed' | 'abandoned'>();
      expectTypeOf<RoleAssignmentEvent['actorKind']>().toEqualTypeOf<'principal' | 'system' | 'bootstrap'>();
      expectTypeOf<RoleAssignmentEvent['actorPrincipalId']>().toEqualTypeOf<string | null>();
      expectTypeOf<RoleAssignmentEvent['settledAt']>().toEqualTypeOf<Date | null>();
    });

    it('Should have no foreign key and check the action, status, actor kind and actor principal (KTD7)', () => {
      expect(config.foreignKeys).toEqual([]);
      expect(ROLE_ASSIGNMENT_ACTIONS).toEqual(['grant', 'revoke']);
      expect(ROLE_ASSIGNMENT_STATUSES).toEqual(['pending', 'applied', 'failed', 'abandoned']);
      expect(ROLE_ASSIGNMENT_ACTOR_KINDS).toEqual(['principal', 'system', 'bootstrap']);
      expect(config.checks.map((check) => check.name)).toEqual([
        'role_assignment_events_action_check',
        'role_assignment_events_status_check',
        'role_assignment_events_actor_kind_check',
        'role_assignment_events_actor_principal_check',
      ]);
    });

    it('Should index a person’s history by id, an object’s history by time and the pending rows per tuple', () => {
      expect(indexColumns(findIndex(config, 'role_assignment_events_subject_id_idx'))).toEqual([
        'subject_principal_id',
        'id',
      ]);
      // A workspace's Activity: its rows newest first by (created_at, id).
      expect(indexColumns(findIndex(config, 'role_assignment_events_object_created_at_idx'))).toEqual([
        'object_type',
        'object_id',
        'created_at',
        'id',
      ]);
      const pending = findIndex(config, 'role_assignment_events_pending_idx');
      expect(indexColumns(pending)).toEqual(['relation', 'object_type', 'object_id', 'subject_principal_id']);
      expect(pending?.config.where).toBeDefined();
    });
  });

  describe('openfga_store', () => {
    const config = getTableConfig(openfgaStore);
    const columns = byName(config.columns);

    it('Should be a single row of store id, model id, model hash and update time in core (R14)', () => {
      expect(`${config.schema}.${config.name}`).toBe('core.openfga_store');
      expect([...columns.keys()]).toEqual(['singleton', 'store_id', 'model_id', 'model_hash', 'updated_at']);
      expect(columns.get('singleton')).toMatchObject({ primary: true, default: true, columnType: 'PgBoolean' });
      expect(config.checks.map((check) => check.name)).toEqual(['openfga_store_singleton_check']);
      expectTypeOf<OpenfgaStore>().toEqualTypeOf<{
        singleton: boolean;
        storeId: string;
        modelId: string;
        modelHash: string;
        updatedAt: Date;
      }>();
    });

    it('Should stamp updated_at with the time of each rewrite, not only the first insert', () => {
      const updatedAt = columns.get('updated_at');
      expect(updatedAt?.getSQLType()).toBe('timestamp with time zone');
      expect(updatedAt).toMatchObject({ notNull: true, hasDefault: true });
      const before = Date.now();
      const stamped: unknown = updatedAt?.onUpdateFn?.();
      if (!(stamped instanceof Date)) throw new Error('updated_at has no update time');
      expect(stamped.getTime()).toBeGreaterThanOrEqual(before);
    });
  });
});
