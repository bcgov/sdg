import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import { createSessionDatabase } from './session-database.js';
import { sessions } from './sessions.schema.js';

describe('createSessionDatabase', () => {
  it('wraps a pg Pool with the sessions schema and snake_case casing', async () => {
    const pool = new Pool({ connectionString: 'postgres://user:pass@localhost:5432/db' });
    try {
      const db = createSessionDatabase(pool);
      const query = db.select().from(sessions).toSQL();
      expect(query.sql).toContain('"sessions"');
      expect(query.sql).toContain('"destroyed_at"');
    } finally {
      await pool.end();
    }
  });
});
