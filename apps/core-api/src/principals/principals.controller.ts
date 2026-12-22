import { setTimeout as sleep } from 'node:timers/promises';

import {
  Controller,
  ForbiddenException,
  HttpCode,
  Inject,
  Logger,
  Post,
  ServiceUnavailableException,
  UseGuards,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { InternalGuard } from '../auth/audience.guards.js';
import { readCallerProfile } from '../auth/caller-profile.js';
import type { Caller } from '../auth/caller.js';
import { ConsoleGate } from '../auth/console-gate.js';
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import { warnOnTokenProfileClaims } from '../auth/profile-claims.js';
import { UserinfoClient } from '../auth/userinfo.client.js';
import { RoleAssignmentsService, type RoleChange, type RoleChangeResult } from '../authz/role-assignments.service.js';
import type { GlobalRoleName } from '../authz/roles.js';
import { loginResponseSchema, type LoginResponse } from './principals.schemas.js';
import { PrincipalsService } from './principals.service.js';

/** How long sign-in waits before asking once more when its role grant is in progress. */
export const GRANT_IN_PROGRESS_RETRY_MS = 500;

const UNAVAILABLE_MESSAGE = 'Sign-in is temporarily unavailable';

const isHeld = ({ outcome }: RoleChangeResult): boolean => outcome === 'changed' || outcome === 'unchanged';

/**
 * The BFFs' sign-in step: after the code exchange, the BFF sends the fresh access token and core-api creates or
 * refreshes the caller's principal, then grants the app's role: portal user, or console staff followed by the
 * console gate. Upserting first records a refused console user. Outside /api, so no forwarder reaches it.
 */
@ApiTags('internal')
@ApiBearerAuth()
@Controller({ path: 'internal/principals', version: VERSION_NEUTRAL })
@UseGuards(InternalGuard)
export class PrincipalsController {
  private readonly logger = new Logger(PrincipalsController.name);
  private readonly principals: PrincipalsService;
  private readonly userinfo: UserinfoClient;
  private readonly gate: ConsoleGate;
  private readonly roles: RoleAssignmentsService;

  constructor(
    @Inject(PrincipalsService) principals: PrincipalsService,
    @Inject(UserinfoClient) userinfo: UserinfoClient,
    @Inject(ConsoleGate) gate: ConsoleGate,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
  ) {
    this.principals = principals;
    this.userinfo = userinfo;
    this.gate = gate;
    this.roles = roles;
  }

  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ description: 'The caller’s principal, created or refreshed', standardSchema: loginResponseSchema })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token, or Keycloak refused it at userinfo' })
  @ApiForbiddenResponse({
    description:
      'A console user the console gate refuses (reason `console-closed`, `self-service-not-enabled` or `console-admin-required`; the principal and their staff role are still recorded), or a service account',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Keycloak’s signing keys or userinfo endpoint are unreachable, or OpenFGA could not confirm the role granted or answer the console gate',
  })
  async login(@CurrentCaller() caller: Caller): Promise<LoginResponse> {
    // InternalGuard already refuses service accounts; the check narrows the kind for the sign-in marker.
    if (caller.kind === 'service-account') throw new ForbiddenException();
    warnOnTokenProfileClaims(this.logger, caller.user.claims);
    const profile = await readCallerProfile(this.userinfo, caller, this.logger, UNAVAILABLE_MESSAGE);
    const { principalId } = await this.principals.upsertFromLogin(profile, caller.kind);
    if (caller.kind === 'console-user') {
      await this.grantStaffAtSignIn(principalId);
      await this.gate.admitPrincipal(principalId);
    } else {
      this.requireHeld('portal-user', principalId, await this.grantAtSignIn('portal-user', principalId));
    }
    return { principalId, name: profile.name, email: profile.email };
  }

  /** Grants the app's sign-in role as the system; asks once more after a short wait when it is in progress. */
  private async grantAtSignIn(role: GlobalRoleName, principalId: string): Promise<RoleChangeResult> {
    const change: RoleChange = { role, principalId, actor: { kind: 'system' } };
    const result = await this.roles.grant(change);
    if (result.outcome !== 'in-progress') return result;
    await sleep(GRANT_IN_PROGRESS_RETRY_MS);
    return this.roles.grant(change);
  }

  /**
   * Console staff at a console sign-in. A console admin needs no staff role, so when it isn't confirmed (a saved
   * grant is pushed later by the sync job) they still sign in; anyone else is 503.
   */
  private async grantStaffAtSignIn(principalId: string): Promise<void> {
    const result = await this.grantAtSignIn('console-staff', principalId);
    if (isHeld(result) || !(await this.gate.holdsConsoleAdmin(principalId))) {
      this.requireHeld('console-staff', principalId, result);
      return;
    }
    this.logger.warn({
      msg: 'Signed a console admin in although their console staff grant could not be confirmed',
      principalId,
      role: 'console-staff',
      outcome: result.outcome,
    });
  }

  /** 503 unless the sign-in role is held. */
  private requireHeld(role: GlobalRoleName, principalId: string, result: RoleChangeResult): void {
    if (isHeld(result)) return;
    this.logger.warn({
      msg: 'Refused a sign-in: its role grant could not be confirmed',
      principalId,
      role,
      outcome: result.outcome,
    });
    throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
  }
}
