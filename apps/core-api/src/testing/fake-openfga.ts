import type { RoleActor } from '../authz/role-assignments.service.js';

/**
 * The default test kit's OpenFGA (KTD15): the in-memory `FakeAuthzClient`, provided under `AUTHZ_CLIENT` by
 * `createTestApp` and exposed as `t.authz`. Grant and withhold roles through `t.roles` (the real
 * `RoleAssignmentsService`, so history rows are written as in production); switch OpenFGA off with
 * `t.authz.available = false`.
 */
export { FakeAuthzClient } from '../authz/testing/fake-authz.client.js';

/** The actor the test kit's grants record: the bootstrap command, as a first admin is granted in an environment. */
export const TEST_GRANT_ACTOR: RoleActor = { kind: 'bootstrap', operator: 'test-kit' };
