import {
  type HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { AUTHZ_CLIENT } from '../authz/authz-client.token.js';
import type { AuthzClient } from '../authz/openfga.client.js';
import { RoleAssignmentsService } from '../authz/role-assignments.service.js';
import { accessTuple, AUTHZ_UNAVAILABLE_MESSAGE } from '../authz/roles.js';
import { PrincipalsService } from '../principals/principals.service.js';
import type { Caller } from './caller.js';

/**
 * The portal user check a guard requires of a portal caller (KTD9): looks up the caller's principal and asks OpenFGA
 * for `can_access` on `portal:sdg`. Unavailable is 503. Denied (or no principal) is 401 when the person has no applied
 * grant in the history (sign in again, which grants it), otherwise 503, so a resident is sent through sign-in at most
 * once (R12). Console callers go through `ConsoleGate` instead (KTD12).
 */
@Injectable()
export class RoleAccess {
  private readonly logger = new Logger(RoleAccess.name);
  private readonly principals: PrincipalsService;
  private readonly authz: AuthzClient;
  private readonly roles: RoleAssignmentsService;

  constructor(
    @Inject(PrincipalsService) principals: PrincipalsService,
    @Inject(AUTHZ_CLIENT) authz: AuthzClient,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
  ) {
    this.principals = principals;
    this.authz = authz;
    this.roles = roles;
  }

  async requirePortalUser(caller: Caller): Promise<void> {
    const principal = await this.principals.findByIdentity(caller.user.issuer, caller.user.subject);
    const principalId = principal?.id;
    const result =
      principalId === undefined ? 'denied' : await this.authz.check(accessTuple('portal-user', principalId));
    if (result === 'allowed') return;
    if (result === 'unavailable') {
      this.logger.warn({ msg: 'Refused a request: OpenFGA could not answer the role check', role: 'portal-user' });
      throw new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
    }
    throw await this.denial(principalId);
  }

  private async denial(principalId: string | undefined): Promise<HttpException> {
    if (principalId !== undefined && (await this.roles.hasAppliedGrant(principalId, 'portal-user'))) {
      this.logger.warn({ msg: 'A principal granted portal user no longer holds it in OpenFGA', principalId });
      return new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
    }
    return new UnauthorizedException();
  }
}
