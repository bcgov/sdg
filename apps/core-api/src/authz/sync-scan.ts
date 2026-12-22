import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { ROLE_NAMES, isWorkspaceRole, type GlobalRoleName, type RoleName } from './roles.js';
import type { Scan } from './sync-findings.js';
import { scanRole } from './sync-scan-roles.js';
import { scanWorkspaces } from './sync-scan-workspaces.js';

/** The roles held outside any workspace: console admin, console staff, portal user. */
export const GLOBAL_ROLE_NAMES = ROLE_NAMES.filter((role: RoleName): role is GlobalRoleName => !isWorkspaceRole(role));

/**
 * Compares OpenFGA with the tables for every role and workspace (KTD7, KTD9), reading OpenFGA in pages of 100. Never
 * writes. `unavailable` when OpenFGA couldn't be read for any of them, since a partial comparison could mislead.
 */
export async function scanAll(db: Database, client: AuthzClient): Promise<Scan | 'unavailable'> {
  const scans = await Promise.all([
    ...GLOBAL_ROLE_NAMES.map((role) => scanRole(db, client, role)),
    scanWorkspaces(db, client),
  ]);
  const findings = [];
  const summaries = [];
  for (const scan of scans) {
    if (scan === 'unavailable') return 'unavailable';
    findings.push(...scan.findings);
    summaries.push(scan.summary);
  }
  return { findings, summaries };
}
