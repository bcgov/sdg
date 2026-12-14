import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** A file of the edge's config (`apps/portal-web/caddy/<name>`), as text. */
export const caddy = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../caddy/${name}`, import.meta.url)), 'utf8');

/** The text of the block that `opener` starts, up to its closing brace at the opener's own indentation. */
export function block(source: string, opener: RegExp): string {
  const match = opener.exec(source);
  if (!match) throw new Error(`No block matching ${opener}`);
  const indent = /^\t*/.exec(match[0])![0];
  const end = source.indexOf(`\n${indent}}`, match.index);
  if (end < 0) throw new Error(`Unclosed block ${opener}`);
  return source.slice(match.index, end);
}

/** Where each host's site starts in the production Caddyfile and in Caddyfile.dev (compose). */
export const SITES = {
  Caddyfile: {
    portal: /^\thandle \{$/m,
    console: /^\thandle @console \{$/m,
    gateway: /^\thandle @gateway \{$/m,
  },
  'Caddyfile.dev': {
    portal: /^sdg\.localhost \{$/m,
    console: /^console\.sdg\.localhost \{$/m,
    gateway: /^gateway\.sdg\.localhost \{$/m,
  },
} as const;
