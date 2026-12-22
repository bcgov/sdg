import {
  ForbiddenException,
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
import { accessTuple, type RoleName } from '../authz/roles.js';
import { PrincipalsService } from '../principals/principals.service.js';
import type { Caller } from './caller.js';

/** The machine-readable reason on the 403 a console caller without console admin gets (KTD9, KTD10). */
export const CONSOLE_ADMIN_REQUIRED = 'console-admin-required';

const UNAVAILABLE_MESSAGE = 'Authorization is temporarily unavailable';

/**
 * The role a guard requires of a person caller (KTD9): looks up the caller's principal and asks OpenFGA for
 * `can_access` on the role's object. Unavailable is 503. Denied (or no principal) is 403 with reason
 * `console-admin-required` for console admin; for portal user it is 401 when the person has no applied grant in the
 * history (sign in again, which grants it), otherwise 503, so a resident is sent through sign-in at most once (R12).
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

  async require(caller: Caller, role: RoleName): Promise<void> {
    const principal = await this.principals.findByIdentity(caller.user.issuer, caller.user.subject);
    const result = principal === undefined ? 'denied' : await this.authz.check(accessTuple(role, principal.id));
    if (result === 'allowed') return;
    if (result === 'unavailable') {
      this.logger.warn({ msg: 'Refused a request: OpenFGA could not answer the role check', role });
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
    throw await this.denial(role, principal?.id);
  }

  private async denial(role: RoleName, principalId: string | undefined): Promise<HttpException> {
    if (role === 'console-admin') {
      return new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Console admin is required',
        reason: CONSOLE_ADMIN_REQUIRED,
      });
    }
    if (principalId !== undefined && (await this.roles.hasAppliedGrant(principalId, role))) {
      this.logger.warn({ msg: 'A principal granted portal user no longer holds it in OpenFGA', principalId });
      return new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
    return new UnauthorizedException();
  }
}
