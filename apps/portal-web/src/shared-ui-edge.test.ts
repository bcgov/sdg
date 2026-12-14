// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// The routing and cross-origin rules for shared-ui, read from the Caddy configs so a regression fails here and not
// only in the container smoke scripts (scripts/images-smoke.sh, scripts/compose-smoke.sh), which check the same
// behaviour on running images.
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const common = read('../caddy/common.caddy');
const sharedUiCaddyfile = read('../../../packages/shared-ui/Caddyfile');

/** The body of the `(name) { ... }` snippet in common.caddy. */
function snippet(name: string): string {
  const body = common.match(new RegExp(`^\\(${name}\\) \\{\\n([\\s\\S]*?)^\\}`, 'm'))?.[1];
  if (body === undefined) throw new Error(`common.caddy has no (${name}) snippet`);
  return body;
}

const crossOrigin = snippet('shared_ui_cross_origin');
// Caddy's path_regexp is RE2; this pattern uses only syntax JavaScript reads the same way.
const publicPath = new RegExp(crossOrigin.match(/@shared_ui_public path_regexp (\S+)/)?.[1] ?? '^$');

describe('edge cross-origin grant for shared-ui', () => {
  it.each([
    '/shared-ui/v1/loader.js',
    '/shared-ui/v1/manifest.json',
    '/shared-ui/v1/bundles/shared-ui-AbC_12-x.js',
    '/shared-ui/v2/loader.js',
  ])('grants cross-origin access to the served file %s', (path) => {
    expect(path).toMatch(publicPath);
  });

  it.each([
    '/shared-ui/header/v1/loader.js',
    '/shared-ui/header/v1/manifest.json',
    '/shared-ui/header/v1/bundles/sdg-header-abc.js',
    '/shared-ui/v1/loader.json',
    '/shared-ui/v1/',
    '/shared-ui/v1/bundles/',
    '/shared-ui/v1/bundles/a/b.js',
    '/shared-ui/v1/loader.js/extra',
    '/api/shared-ui/v1/loader.js',
  ])('keeps %s same-origin', (path) => {
    expect(path).not.toMatch(publicPath);
  });

  it('sets the headers only on a 2xx or 304, after security_headers', () => {
    expect(crossOrigin).toMatch(/header @shared_ui_public \{[^}]*Access-Control-Allow-Origin "\*"/);
    expect(crossOrigin).toMatch(/header @shared_ui_public \{[^}]*Cross-Origin-Resource-Policy "cross-origin"/);
    expect(crossOrigin).toMatch(/header @shared_ui_public \{[^}]*\bdefer\b/);
    expect(crossOrigin).toMatch(/header @shared_ui_public \{[^}]*match status 2xx 304/);
  });

  it.each(['Caddyfile', 'Caddyfile.dev'])('%s proxies /shared-ui/* and imports the grant', (name) => {
    const config = read(`../caddy/${name}`);
    expect(config).toMatch(/handle_path \/shared-ui\/\* \{\s*reverse_proxy \{\$SHARED_UI_URL\}/);
    expect(config).toContain('import shared_ui_cross_origin');
    expect(config).not.toMatch(/\/shared-ui\/header\//);
  });
});

describe('shared-ui static server', () => {
  it('routes only the current major and the health check, with no route for the old header path', () => {
    const routes = [...sharedUiCaddyfile.matchAll(/^\s*(?:handle|header) (\/\S*)/gm)].map(([, path]) => path);
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) expect(route).toMatch(/^\/(v1\/|healthz$)/);
    expect(sharedUiCaddyfile).not.toMatch(/header\/v\d/);
  });

  it('serves a missing file as a 404 rather than falling back to another file', () => {
    expect(sharedUiCaddyfile).not.toMatch(/try_files/);
    expect(sharedUiCaddyfile).toMatch(/handle \{\s*root \* \/srv\s*file_server\s*\}/);
  });
});
