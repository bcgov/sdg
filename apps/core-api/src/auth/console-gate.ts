import { ForbiddenException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { AUTHZ_CLIENT } from '../authz/authz-client.token.js';
import type { AuthzClient, TupleKey } from '../authz/openfga.client.js';
import { accessTuple, AUTHZ_UNAVAILABLE_MESSAGE, objectOf, userOf } from '../authz/roles.js';
import { FlagEvaluationService } from '../feature-flags/flag-evaluation.service.js';
import { PrincipalsService } from '../principals/principals.service.js';
import type { Caller } from './caller.js';

/** The flag that lets console staff without console admin in. */
export const SELF_SERVICE_FLAG = 'self_service';

/** No console role at all: console-web ejects to not-authorized. */
export const CONSOLE_ADMIN_REQUIRED = 'console-admin-required';

/**
 * The 403 reasons of the console's guards and sign-in. The first three eject to not-authorized;
 * `platform-admin-required` keeps a staff member on the page with an in-place refusal.
 */
export const CONSOLE_REFUSALS = {
  [CONSOLE_ADMIN_REQUIRED]: 'Console admin is required',
  'self-service-not-enabled': 'The console is not enabled for this person',
  'console-closed': 'The console is not open to staff right now',
  'platform-admin-required': 'Platform admin is required',
} as const;

export type ConsoleRefusal = keyof typeof CONSOLE_REFUSALS;

const refuse = (reason: ConsoleRefusal) =>
  new ForbiddenException({ statusCode: 403, error: 'Forbidden', message: CONSOLE_REFUSALS[reason], reason });

/** A caller the console gate admitted: their principal, and whether they hold console admin (platform admin). */
export interface AdmittedCaller {
  principalId: string;
  platformAdmin: boolean;
}

/** `can_enter` on `console:sdg`: staff or admin. */
const enterTuple = (principalId: string): TupleKey => ({
  user: userOf(principalId),
  relation: 'can_enter',
  object: objectOf('console-admin'),
});

/**
 * Who may use the console. The gate admits console admins, and staff for whom `self_service` is enabled;
 * `requirePlatformAdmin` admits console admins only. A caller holding no console role, or with no principal, is
 * `console-admin-required`. OpenFGA unavailable is 503. Console admins never reach the flag.
 */
@Injectable()
export class ConsoleGate {
  private readonly logger = new Logger(ConsoleGate.name);
  private readonly principals: PrincipalsService;
  private readonly authz: AuthzClient;
  private readonly flags: FlagEvaluationService;

  constructor(
    @Inject(PrincipalsService) principals: PrincipalsService,
    @Inject(AUTHZ_CLIENT) authz: AuthzClient,
    @Inject(FlagEvaluationService) flags: FlagEvaluationService,
  ) {
    this.principals = principals;
    this.authz = authz;
    this.flags = flags;
  }

  /**
   * The console gate for a request's caller (`ConsoleGuard`, the console branch of the shared guards and
   * `WorkspaceGuard`), answering who the admitted caller is and whether they are a console admin.
   */
  async admitted(caller: Caller): Promise<AdmittedCaller> {
    const principalId = await this.principalIdOf(caller);
    const platformAdmin = await this.admitPrincipal(principalId);
    if (principalId === undefined) throw refuse(CONSOLE_ADMIN_REQUIRED);
    return { principalId, platformAdmin };
  }

  /**
   * The console gate for a principal already looked up (sign-in has just upserted it); undefined is no principal.
   * Answers whether they were admitted as a console admin.
   */
  async admitPrincipal(principalId: string | undefined): Promise<boolean> {
    if (await this.isAdmin(principalId)) return true;
    const staffId = await this.requireStaff(principalId);
    const state = await this.flags.stateFor(SELF_SERVICE_FLAG, 'console', staffId);
    if (state === 'off') throw refuse('console-closed');
    if (state === 'not-enabled') throw refuse('self-service-not-enabled');
    return false;
  }

  /** `PlatformGuard`: console admins only; staff are refused in place, whatever the flag says. */
  async requirePlatformAdmin(caller: Caller): Promise<void> {
    const principalId = await this.principalIdOf(caller);
    if (await this.isAdmin(principalId)) return;
    await this.requireStaff(principalId);
    throw refuse('platform-admin-required');
  }

  /** Whether the principal holds console admin in OpenFGA; 503 when it can't answer. */
  holdsConsoleAdmin(principalId: string): Promise<boolean> {
    return this.isAdmin(principalId);
  }

  private async principalIdOf(caller: Caller): Promise<string | undefined> {
    return (await this.principals.findByIdentity(caller.user.issuer, caller.user.subject))?.id;
  }

  private async isAdmin(principalId: string | undefined): Promise<boolean> {
    if (principalId === undefined) return false;
    return (await this.check(accessTuple('console-admin', principalId))) === 'allowed';
  }

  /** The principal id when they may enter the console (staff or admin); `console-admin-required` otherwise. */
  private async requireStaff(principalId: string | undefined): Promise<string> {
    if (principalId === undefined || (await this.check(enterTuple(principalId))) !== 'allowed') {
      throw refuse(CONSOLE_ADMIN_REQUIRED);
    }
    return principalId;
  }

  private async check(tuple: TupleKey): Promise<'allowed' | 'denied'> {
    const result = await this.authz.check(tuple);
    if (result !== 'unavailable') return result;
    this.logger.warn({
      msg: 'Refused a console request: OpenFGA could not answer the check',
      relation: tuple.relation,
    });
    throw new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
  }
}
