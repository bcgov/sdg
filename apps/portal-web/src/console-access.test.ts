// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { block, caddy, SITES } from './test-support/caddyfile';

// Console access by network (SDG-786): the console site imports common.caddy's console_allowed_ranges before anything
// else, so a caller outside CONSOLE_ALLOWED_RANGES gets the edge's 403 and reaches neither console-web nor console-api.
// The portal and gateway hosts never check it. scripts/images-smoke.sh checks the same at runtime.

/** The site's directives in order, comments and blank lines dropped. */
const directives = (site: string) =>
  site
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));

describe.each(Object.entries(SITES))('console access in %s', (file, openers) => {
  const source = caddy(file);

  it('checks the console host first, before telemetry and the proxies', () => {
    const consoleSite = directives(block(source, openers.console));
    const first = consoleSite.findIndex((line) => line.startsWith('import collect_') || line.includes('_proxy'));
    expect(consoleSite.indexOf('import console_allowed_ranges')).toBeGreaterThanOrEqual(0);
    expect(consoleSite.indexOf('import console_allowed_ranges')).toBeLessThan(first);
  });

  it.each(['portal', 'gateway'] as const)('never checks the %s host', (host) => {
    expect(block(source, openers[host])).not.toContain('console_allowed_ranges');
  });
});

describe('the production edge', () => {
  it('reads the client address the router saw, not what the caller put in front of X-Forwarded-For', () => {
    expect(block(caddy('Caddyfile'), /^\tservers \{$/m)).toMatch(/^\t\ttrusted_proxies_strict$/m);
  });
});

describe('console_allowed_ranges in common.caddy', () => {
  const snippet = block(caddy('common.caddy'), /^\(console_allowed_ranges\) \{$/m);

  it('allows every address when CONSOLE_ALLOWED_RANGES is unset', () => {
    expect(snippet).toContain('not client_ip {$CONSOLE_ALLOWED_RANGES:0.0.0.0/0 ::/0}');
  });

  it('answers /api* with a JSON 403 and every other path with a 403 naming the VPN', () => {
    expect(snippet).toMatch(/handle \/api\* \{[\s\S]*respond `\{.*"statusCode":403\}` 403/);
    expect(snippet).toMatch(/respond ".*VPN.*" 403/);
  });

  it('throws when no block matches or a block is unclosed', () => {
    expect(() => block('empty {}', /^\tmissing \{$/m)).toThrow(/No block matching/);
    expect(() => block('\thandle {\n\t\trespond 200\n', /^\thandle \{$/m)).toThrow(/Unclosed block/);
  });
});
