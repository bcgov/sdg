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
import { CurrentCaller } from '../auth/current-caller.decorator.js';
import { warnOnTokenProfileClaims } from '../auth/profile-claims.js';
import { RoleAccess } from '../auth/role-access.js';
import { UserinfoClient } from '../auth/userinfo.client.js';
import { RoleAssignmentsService, type RoleChange } from '../authz/role-assignments.service.js';
import { loginResponseSchema, type LoginResponse } from './principals.schemas.js';
import { PrincipalsService } from './principals.service.js';

/** How long sign-in waits before asking once more when the portal-user grant is in progress (KTD12). */
export const GRANT_IN_PROGRESS_RETRY_MS = 500;

const UNAVAILABLE_MESSAGE = 'Sign-in is temporarily unavailable';

/**
 * The BFFs' sign-in step: after the code exchange, the BFF sends the fresh access token and core-api
 * creates or refreshes the caller's principal, then checks or grants the app's role (KTD12). Upserting first records
 * a refused console user (R6). Outside /api, so no forwarder ever reaches it.
 */
@ApiTags('internal')
@ApiBearerAuth()
@Controller({ path: 'internal/principals', version: VERSION_NEUTRAL })
@UseGuards(InternalGuard)
export class PrincipalsController {
  private readonly logger = new Logger(PrincipalsController.name);
  private readonly principals: PrincipalsService;
  private readonly userinfo: UserinfoClient;
  private readonly access: RoleAccess;
  private readonly roles: RoleAssignmentsService;

  constructor(
    @Inject(PrincipalsService) principals: PrincipalsService,
    @Inject(UserinfoClient) userinfo: UserinfoClient,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
  ) {
    this.principals = principals;
    this.userinfo = userinfo;
    this.access = access;
    this.roles = roles;
  }

  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ description: 'The caller’s principal, created or refreshed', standardSchema: loginResponseSchema })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token, or Keycloak refused it at userinfo' })
  @ApiForbiddenResponse({
    description:
      'A console user without console admin in OpenFGA (reason `console-admin-required`; the principal is still recorded), or a service account',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Keycloak’s signing keys or userinfo endpoint are unreachable, or OpenFGA could not check console admin or confirm portal user',
  })
  async login(@CurrentCaller() caller: Caller): Promise<LoginResponse> {
    // InternalGuard already refuses service accounts; the check narrows the kind for the sign-in marker.
    if (caller.kind === 'service-account') throw new ForbiddenException();
    warnOnTokenProfileClaims(this.logger, caller.user.claims);
    const profile = await readCallerProfile(this.userinfo, caller, this.logger, UNAVAILABLE_MESSAGE);
    const { principalId } = await this.principals.upsertFromLogin(profile, caller.kind);
    if (caller.kind === 'console-user') await this.access.requirePrincipal(principalId, 'console-admin');
    else await this.grantPortalUser(principalId);
    return { principalId, name: profile.name, email: profile.email };
  }

  /** Grants portal user as the system (R11); asks once more after a short wait when it is in progress (KTD12). */
  private async grantPortalUser(principalId: string): Promise<void> {
    const change: RoleChange = { role: 'portal-user', principalId, actor: { kind: 'system' } };
    let result = await this.roles.grant(change);
    if (result.outcome === 'in-progress') {
      await sleep(GRANT_IN_PROGRESS_RETRY_MS);
      result = await this.roles.grant(change);
    }
    if (result.outcome === 'changed' || result.outcome === 'unchanged') return;
    this.logger.warn({
      msg: 'Refused a sign-in: portal user could not be confirmed',
      principalId,
      outcome: result.outcome,
    });
    throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
  }
}
