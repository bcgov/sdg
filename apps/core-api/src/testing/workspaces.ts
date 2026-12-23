import {
  featureFlags,
  roleAssignmentEvents,
  serviceEvents,
  services,
  serviceVersionRelated,
  workspaceEvents,
  workspaces,
} from '@repo/database';
import { eq } from 'drizzle-orm';

import { SELF_SERVICE_FLAG } from '../auth/console-gate.js';
import type { WorkspaceRoleName } from '../authz/roles.js';
import { FlagCache } from '../feature-flags/flag-cache.service.js';
import { PrincipalsService } from '../principals/principals.service.js';
import type { SignedIn, TestApp } from './app.js';
import { deletePrincipals } from './database.js';

export const WORKSPACES = '/api/v1/console/workspaces';

/** Sets `self_service` in the table and drops this pod's cached flags: on at 100% lets every staff member in. */
export async function setSelfService(t: TestApp, enabled: boolean, rolloutPct = 100): Promise<void> {
  await t.database.db.update(featureFlags).set({ enabled, rolloutPct }).where(eq(featureFlags.key, SELF_SERVICE_FLAG));
  t.app.get(FlagCache).invalidate();
}

/** A console user who signed in once (granted console staff), named `name` by userinfo. */
export async function signInStaff(t: TestApp, sub: string, name = sub): Promise<SignedIn> {
  t.idp.profiles[sub] = { name, email: `${sub}@example.com` };
  const token = await t.idp.consoleToken([], { sub });
  const res = await t.http().post('/internal/principals/login').set('Authorization', `Bearer ${token}`);
  if (res.status !== 200 && res.status !== 403) throw new Error(`Sign-in of ${sub}: ${res.status}`);
  const principal = await t.app.get(PrincipalsService).findByIdentity(t.idp.issuer, sub);
  if (principal === undefined) throw new Error(`No principal for ${sub}`);
  return { token, principalId: principal.id };
}

/** Creates a workspace through the API as `token` (a console admin), naming its first admin: its id. */
export async function createWorkspace(
  t: TestApp,
  token: string,
  name: string,
  firstAdminPrincipalId: string,
): Promise<string> {
  const res = await t
    .http()
    .post(WORKSPACES)
    .set('Authorization', `Bearer ${token}`)
    .send({ name, description: `About ${name}`, firstAdminPrincipalId });
  if (res.status !== 201) throw new Error(`Creating ${name}: ${res.status} ${JSON.stringify(res.body)}`);
  const id: unknown = res.body.workspace?.id;
  if (typeof id !== 'string') throw new Error(`Creating ${name} answered no id`);
  return id;
}

/** Grants a workspace role as the system would; fails the test unless it landed. */
export async function grantMember(
  t: TestApp,
  workspaceId: string,
  principalId: string,
  role: WorkspaceRoleName,
): Promise<void> {
  const result = await t.roles.grant({ role, principalId, objectId: workspaceId, actor: { kind: 'system' } });
  if (result.outcome !== 'changed') throw new Error(`Granting ${role}: ${result.outcome}`);
}

/** Empties every table a workspace test writes, and OpenFGA's tuples with them. */
export async function resetWorkspaces(t: TestApp): Promise<void> {
  t.authz.available = true;
  await deletePrincipals(t.database.db);
  // A workspace that holds services, and a service that another names as related, refuse to be deleted.
  await t.database.db.delete(serviceVersionRelated);
  await t.database.db.delete(services);
  await Promise.all([
    t.database.db.delete(serviceEvents),
    t.database.db.delete(workspaces),
    t.database.db.delete(workspaceEvents),
    t.database.db.delete(roleAssignmentEvents),
  ]);
  const reads = await Promise.all(
    ['workspace:', 'console:', 'portal:'].map((prefix) => t.authz.read({ object: prefix })),
  );
  const held = reads.flatMap((read) => (read.status === 'ok' ? read.tuples : []));
  if (held.length > 0) await t.authz.write({ deletes: held });
}
