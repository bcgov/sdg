import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { organizations, serviceEvents, services, serviceVersions } from './index.js';

describe('services schema', () => {
  it('Should put the organization and service tables in the core schema', () => {
    const tables = [organizations, services, serviceVersions, serviceEvents].map((table) => getTableConfig(table));
    expect(tables.map(({ schema, name }) => `${schema}.${name}`)).toEqual([
      'core.organizations',
      'core.services',
      'core.service_versions',
      'core.service_events',
    ]);
  });
});
