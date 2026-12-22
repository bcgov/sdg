import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { transformer } from '@openfga/syntax-transformer';

/** The authorization model as OpenFGA's JSON, and the SHA-256 of that JSON (`core.openfga_store.model_hash`). */
export interface AuthzModel {
  json: string;
  hash: string;
}

/**
 * Reads the modular model (`fga.mod` and the module files it lists) from `dir` and turns it into the JSON model.
 * `dir` is `dist/authz/` in the image (the Nest build copies `apps/core-api/authz/` there) and `apps/core-api/authz/`
 * in tests.
 */
export async function loadAuthzModel(dir: URL): Promise<AuthzModel> {
  const mod = transformer.transformModFileToJSON(await readFile(new URL('fga.mod', dir), 'utf8'));
  const files = await Promise.all(
    mod.contents.value.map(async ({ value: name }) => ({
      name,
      contents: await readFile(new URL(name, dir), 'utf8'),
    })),
  );
  const model: unknown = transformer.transformModuleFilesToModel(files, mod.schema.value);
  const json = JSON.stringify(model);
  return { json, hash: createHash('sha256').update(json).digest('hex') };
}
