import { workspaces } from '@repo/database';

import { pushWorkspace } from '../../../src/authz/sync-workspace.js';
import type { TestApp } from '../../../src/testing/app.js';
import { MATRIX_WORKSPACE_ID } from '../route-matrix.js';
import type { StaffKind, StaffMembers } from './callers.js';
import { requireStatus, send } from './callers.js';

/** The role each workspace kind holds on the matrix workspace; `wsNone` and `wsOtherAdmin` hold none there. */
const MATRIX_ROLES = [
  ['wsViewer', 'workspace-viewer'],
  ['wsEditor', 'workspace-editor'],
  ['wsAdmin', 'workspace-admin'],
  ['wsAdminOff', 'workspace-admin'],
] as const satisfies readonly (readonly [StaffKind, string])[];

/**
 * The matrix workspace, at the fixed id the workspace-guarded routes are called on, with the workspace kinds' roles in
 * it (granted by the system, as the sync job would), and another workspace whose first admin is `wsOtherAdmin`,
 * created through the API by the console admin.
 */
export async function prepareWorkspaces(t: TestApp, admin: string, staff: StaffMembers): Promise<void> {
  await t.database.db.insert(workspaces).values({
    id: MATRIX_WORKSPACE_ID,
    name: 'Matrix workspace',
    createdByPrincipalId: staff('wsAdmin').principalId,
  });
  if ((await pushWorkspace(t.database.db, t.authz, MATRIX_WORKSPACE_ID)) !== 'synced') {
    throw new Error('Pushing the matrix workspace to OpenFGA did not land');
  }
  for (const [kind, role] of MATRIX_ROLES) {
    // oxlint-disable-next-line no-await-in-loop -- one change at a time under the workspace's lock.
    const result = await t.roles.grant({
      role,
      principalId: staff(kind).principalId,
      objectId: MATRIX_WORKSPACE_ID,
      actor: { kind: 'system' },
    });
    if (result.outcome !== 'changed') throw new Error(`Granting ${role} to ${kind}: ${result.outcome}`);
  }
  const other = await send(t, 'POST', '/api/v1/console/workspaces', admin, {
    name: 'Matrix other workspace',
    firstAdminPrincipalId: staff('wsOtherAdmin').principalId,
  });
  requireStatus(other, 201, 'creating the other workspace');
}
