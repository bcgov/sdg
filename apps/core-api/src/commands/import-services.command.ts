import { parseArgs } from 'node:util';

import { HttpException } from '@nestjs/common';
import { serviceEvents, services, serviceVersions } from '@repo/database';
import { eq, inArray } from 'drizzle-orm';

import type { Transaction } from '../authz/role-locks.js';
import { idSchema } from '../common/id-schema.js';
import type { Database } from '../database/database.module.js';
import { toContentColumns, toServiceParts } from '../services/public-service.mapper.js';
import { changeInWorkspace } from '../services/service-changes.js';
import { missingProperties } from '../services/service-completeness.js';
import { insertParts, readVersions } from '../services/service-content.js';
import { serviceContentInputSchema, type ServiceContentBody } from '../services/service-content.schemas.js';
import { recordServiceEvent } from '../services/service-events.js';
import { publishVersion } from '../services/service-lifecycle.service.js';
import { errorMessage } from './entrypoint.js';
import { IMPORTED_SERVICES, type ImportedService } from './imported-services/index.js';

export const USAGE = String.raw`Usage:
  import-services --workspace <workspace id> --operator <IDIR username> --reason <text> [--publish]
  import-services --help

Imports the ${IMPORTED_SERVICES.length} services the portal used to list into the workspace, as drafts filled in from
official web pages (R31). Residents see none of them until staff check them and publish, or, with --publish, see at once
every service that has all it needs; the rest stay drafts. Each service's
history records actor kind "bootstrap", the operator's IDIR username and the reason. Run it once per environment: a
service that exists or has any history, in any workspace, is skipped, so running it again never brings back a deleted
draft and never publishes one an earlier run created.

  --workspace  the id of an active workspace, from its address in the console (/w/<workspace id>/overview)
  --operator   your IDIR username, recorded as the actor (required)
  --reason     why, recorded in the history (required)
  --publish    also publish the services that are complete, though nobody responsible for them has checked them

Prints one tab-separated line per service (created, published or skipped, its id, its name), then the totals.

Exit codes: 0 imported, or nothing left to import; 2 bad arguments; 1 anything else (no such workspace, an archived
one, database unavailable), nothing imported.

In an OpenShift namespace, run it in a running core-api pod's core-api container, which has the settings:
  oc exec deploy/<release>-core-api -c core-api -- node --env-file=/vault/secrets/core-api.env dist/import-services.js \
    --workspace <workspace id> --operator <IDIR username> --reason "<why>"`;

export interface ImportServicesDeps {
  db: Database;
  out: (line: string) => void;
  err: (line: string) => void;
}

interface Import {
  workspaceId: string;
  operator: string;
  reason: string;
  /** Publish the services that are complete, rather than leaving every one a draft. */
  publish: boolean;
}

export type Parsed = { mode: 'help' } | ({ mode: 'import' } & Import) | { mode: 'invalid'; problem: string };

const options = {
  workspace: { type: 'string' },
  operator: { type: 'string' },
  reason: { type: 'string' },
  publish: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h' },
} as const;

/** Reads the arguments; a blank value counts as missing. */
export function parseImportServicesArgs(argv: readonly string[]): Parsed {
  let values;
  try {
    ({ values } = parseArgs({ args: [...argv], options, strict: true, allowPositionals: false }));
  } catch (error) {
    return { mode: 'invalid', problem: errorMessage(error) };
  }
  if (values.help) return { mode: 'help' };
  const [workspace, operator, reason] = [values.workspace, values.operator, values.reason].map(
    (value) => value?.trim() ?? '',
  );
  const missing = Object.entries({ workspace, operator, reason }).flatMap(([name, value]) =>
    value ? [] : `--${name}`,
  );
  if (!workspace || !operator || !reason) return { mode: 'invalid', problem: `Missing ${missing.join(', ')}` };
  const id = idSchema.safeParse(workspace);
  if (!id.success) return { mode: 'invalid', problem: '--workspace must be a workspace id' };
  return { mode: 'import', workspaceId: id.data, operator, reason, publish: values.publish };
}

/** `--help` and bad arguments, which need no database. */
export type ContextFree = Extract<Parsed, { mode: 'help' | 'invalid' }>;

export const isContextFree = (parsed: Parsed): parsed is ContextFree => parsed.mode !== 'import';

/** Prints the usage, to stdout for `--help` (exit 0), to stderr after an argument error (exit 2). */
export function answerContextFree(parsed: ContextFree, { out, err }: Pick<ImportServicesDeps, 'out' | 'err'>): number {
  if (parsed.mode === 'help') {
    out(USAGE);
    return 0;
  }
  err(`import-services: ${parsed.problem}\n\n${USAGE}`);
  return 2;
}

/** Runs the command; resolves to its exit code. */
export async function runImportServices(argv: readonly string[], deps: ImportServicesDeps): Promise<number> {
  const parsed = parseImportServicesArgs(argv);
  return isContextFree(parsed) ? answerContextFree(parsed, deps) : importAll(parsed, deps);
}

/** The draft's content, checked as a save from the console is, so staff can save it there. */
const toEntry = ({ id, content }: ImportedService) => {
  const checked = serviceContentInputSchema.parse(content);
  return { id, name: checked.name.en, content: checked };
};

/** The ids that have a service or any history, in any workspace (KTD15). */
async function findKnownIds(tx: Transaction, ids: string[]): Promise<Set<string>> {
  const existing = await tx.select({ id: services.id }).from(services).where(inArray(services.id, ids));
  const recorded = await tx
    .selectDistinct({ id: serviceEvents.serviceId })
    .from(serviceEvents)
    .where(inArray(serviceEvents.serviceId, ids));
  return new Set([...existing, ...recorded].map(({ id }) => id));
}

/** Creates the service with its draft, and publishes it if asked and complete; resolves to what it did. */
async function createService(
  tx: Transaction,
  serviceId: string,
  content: ServiceContentBody,
  { workspaceId, operator, reason, publish }: Import,
): Promise<'created' | 'published'> {
  await tx.insert(services).values({ id: serviceId, workspaceId });
  const [version] = await tx
    .insert(serviceVersions)
    .values({ serviceId, ...toContentColumns(content) })
    .returning({ id: serviceVersions.id });
  if (!version) throw new Error('Inserting the draft returned nothing');
  await insertParts(tx, version.id, toServiceParts(content));
  const subject = { serviceId, versionId: version.id, name: content.name };
  await recordServiceEvent(tx, 'imported', subject, { operator }, { reason });
  if (!publish) return 'created';
  const [stored] = await readVersions(tx, eq(serviceVersions.id, version.id));
  if (!stored || missingProperties(stored).length > 0) return 'created';
  await publishVersion(tx, { id: serviceId, publishedVersionId: null, firstPublishedAt: null }, version.id);
  await recordServiceEvent(tx, 'published', subject, { operator }, { reason });
  return 'published';
}

type Outcome = 'created' | 'published' | 'skipped';

async function importAll(request: Import, { db, out, err }: ImportServicesDeps): Promise<number> {
  const entries = IMPORTED_SERVICES.map(toEntry);
  let outcomes: Outcome[];
  try {
    outcomes = await changeInWorkspace(db, request.workspaceId, async (tx) => {
      const known = await findKnownIds(
        tx,
        entries.map(({ id }) => id),
      );
      const done: Outcome[] = [];
      for (const { id, content } of entries) {
        // oxlint-disable-next-line no-await-in-loop -- one at a time: a transaction has a single connection.
        done.push(known.has(id) ? 'skipped' : await createService(tx, id, content, request));
      }
      return done;
    });
  } catch (error) {
    // The workspace doesn't exist or is archived.
    if (!(error instanceof HttpException)) throw error;
    err(`import-services: ${error.message}. Nothing imported.`);
    return 1;
  }
  for (const [index, { id, name }] of entries.entries()) out(`${outcomes[index]}\t${id}\t${name}`);
  const count = (outcome: Outcome) => outcomes.filter((one) => one === outcome).length;
  const published = request.publish ? `published ${count('published')}, ` : '';
  out(`Created ${count('created')} drafts, ${published}skipped ${count('skipped')}.`);
  return 0;
}
