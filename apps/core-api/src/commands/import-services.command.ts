import { parseArgs } from 'node:util';

import { HttpException } from '@nestjs/common';
import { serviceEvents, services, serviceVersions } from '@repo/database';
import { inArray } from 'drizzle-orm';

import type { Transaction } from '../authz/role-locks.js';
import { idSchema } from '../common/id-schema.js';
import type { Database } from '../database/database.module.js';
import { toContentColumns, toServiceParts } from '../services/public-service.mapper.js';
import { changeInWorkspace } from '../services/service-changes.js';
import { insertParts } from '../services/service-content.js';
import {
  serviceContentInputSchema,
  type ServiceContentBody,
  type ServiceContentInput,
} from '../services/service-content.schemas.js';
import { recordServiceEvent } from '../services/service-events.js';
import { errorMessage } from './entrypoint.js';
import { IMPORTED_SERVICES, type ImportedService } from './import-services.data.js';

export const USAGE = String.raw`Usage:
  import-services --workspace <workspace id> --operator <IDIR username> --reason <text>
  import-services --help

Imports the ${IMPORTED_SERVICES.length} services the portal used to list into the workspace, as drafts holding their name,
description and links (R31). Residents see none of them until staff fill in the rest and publish. Each service's
history records actor kind "bootstrap", the operator's IDIR username and the reason. Run it once per environment: a
service that exists or has any history, in any workspace, is skipped, so running it again never brings back a deleted
draft.

  --workspace  the id of an active workspace, from its address in the console (/w/<workspace id>/overview)
  --operator   your IDIR username, recorded as the actor (required)
  --reason     why, recorded in the history (required)

Prints one tab-separated line per service (created or skipped, its id, its name), then the totals.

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
}

export type Parsed = { mode: 'help' } | ({ mode: 'import' } & Import) | { mode: 'invalid'; problem: string };

const options = {
  workspace: { type: 'string' },
  operator: { type: 'string' },
  reason: { type: 'string' },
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
  return { mode: 'import', workspaceId: id.data, operator, reason };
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

/** One online channel per link. Two are described, so staff can tell them apart; applying comes first. */
function channelsOf({ homepage, apply }: ImportedService['links']): ServiceContentInput['hasChannel'] {
  if (apply === undefined) return [{ type: 'online', sdg: { accessURL: homepage } }];
  return [
    { type: 'online', description: { en: 'Apply online' }, sdg: { accessURL: apply } },
    { type: 'online', description: { en: 'Learn about this service' }, sdg: { accessURL: homepage } },
  ];
}

/** The draft's content, checked as a save from the console is, so staff can save it there. */
const toContent = ({ name, description, links }: ImportedService): ServiceContentBody =>
  serviceContentInputSchema.parse({
    name: { en: name },
    description: { en: description },
    hasChannel: channelsOf(links),
  } satisfies ServiceContentInput);

/** The ids that have a service or any history, in any workspace (KTD15). */
async function findKnownIds(tx: Transaction, ids: string[]): Promise<Set<string>> {
  const existing = await tx.select({ id: services.id }).from(services).where(inArray(services.id, ids));
  const recorded = await tx
    .selectDistinct({ id: serviceEvents.serviceId })
    .from(serviceEvents)
    .where(inArray(serviceEvents.serviceId, ids));
  return new Set([...existing, ...recorded].map(({ id }) => id));
}

async function createDraft(
  tx: Transaction,
  serviceId: string,
  content: ServiceContentBody,
  { workspaceId, operator, reason }: Import,
): Promise<void> {
  await tx.insert(services).values({ id: serviceId, workspaceId });
  const [version] = await tx
    .insert(serviceVersions)
    .values({ serviceId, ...toContentColumns(content) })
    .returning({ id: serviceVersions.id });
  if (!version) throw new Error('Inserting the draft returned nothing');
  await insertParts(tx, version.id, toServiceParts(content));
  const subject = { serviceId, versionId: version.id, name: content.name };
  await recordServiceEvent(tx, 'imported', subject, { operator }, { reason });
}

async function importAll(request: Import, { db, out, err }: ImportServicesDeps): Promise<number> {
  const entries = IMPORTED_SERVICES.map((service) => ({
    id: service.id,
    name: service.name,
    content: toContent(service),
  }));
  let known: Set<string>;
  try {
    known = await changeInWorkspace(db, request.workspaceId, async (tx) => {
      const ids = await findKnownIds(
        tx,
        entries.map(({ id }) => id),
      );
      for (const { id, content } of entries) {
        // oxlint-disable-next-line no-await-in-loop -- one at a time: a transaction has a single connection.
        if (!ids.has(id)) await createDraft(tx, id, content, request);
      }
      return ids;
    });
  } catch (error) {
    // The workspace doesn't exist or is archived.
    if (!(error instanceof HttpException)) throw error;
    err(`import-services: ${error.message}. Nothing imported.`);
    return 1;
  }
  for (const { id, name } of entries) out(`${known.has(id) ? 'skipped' : 'created'}\t${id}\t${name}`);
  out(`Created ${entries.length - known.size} drafts, skipped ${known.size}.`);
  return 0;
}
