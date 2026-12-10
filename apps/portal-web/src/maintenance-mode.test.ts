// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { block, caddy, SITES } from './test-support/caddyfile';

// Maintenance mode (SDG-785) is one edge flag, MAINTENANCE_MODE. It puts the portal host (placeholder page, JSON 503 on
// /api*) and the gateway host (JSON 503 on /api*) behind common.caddy's maintenance snippets and must never touch the
// console host, which IDIR admins use to finish PROD's setup. scripts/images-smoke.sh checks the same at runtime.
const maintenanceImports = (text: string) =>
  [...text.matchAll(/^\s*import (maintenance_\S*)$/gm)].map(([, name]) => name);

describe.each(Object.entries(SITES))('maintenance mode in %s', (file, openers) => {
  const source = caddy(file);

  it('puts the portal host behind the placeholder and API snippet', () => {
    expect(maintenanceImports(block(source, openers.portal))).toEqual(['maintenance_{$MAINTENANCE_MODE:off}']);
  });

  it('puts only the gateway host /api behind the 503', () => {
    expect(maintenanceImports(block(source, openers.gateway))).toEqual(['maintenance_api_{$MAINTENANCE_MODE:off}']);
  });

  it('never puts the console host in maintenance', () => {
    const consoleSite = block(source, openers.console);
    expect(consoleSite).toContain('CONSOLE_API_URL');
    expect(maintenanceImports(consoleSite)).toEqual([]);
  });
});

describe('maintenance snippets in common.caddy', () => {
  const common = caddy('common.caddy');

  it('are empty when off, so a missing MAINTENANCE_MODE changes nothing', () => {
    expect(common).toMatch(/^\(maintenance_off\) \{\n\}$/m);
    expect(common).toMatch(/^\(maintenance_api_off\) \{\n\}$/m);
  });

  it('answer /api* with a 503 and keep /shared-ui/ out of the placeholder when on', () => {
    expect(block(common, /^\(maintenance_api_on\) \{$/m)).toMatch(
      /handle \/api\* \{[\s\S]*respond `\{.*"statusCode":503\}` 503/,
    );
    expect(block(common, /^\(maintenance_on\) \{$/m)).toContain('@maintenance_page not path /api* /shared-ui/*');
  });
});
