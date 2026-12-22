import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

import type { AdmittedRequest } from './admitted-caller.decorator.js';
import type { Caller, CallerRequest } from './caller.js';
import { ConsoleGate } from './console-gate.js';
import { PrincipalResolver } from './principal.resolver.js';
import { RoleAccess } from './role-access.js';

/**
 * Authorizes after `PrincipalResolver` verified the token (401/503 come from the resolver): 403 when the caller is not
 * of this guard's audience, then the check for the token's app: portal user for a portal token (`RoleAccess`),
 * the console gate for a console token (`ConsoleGate`). The caller stays on the request (`@CurrentCaller()`).
 */
export abstract class AudienceGuard implements CanActivate {
  private readonly resolver: PrincipalResolver;
  protected readonly access: RoleAccess;
  protected readonly gate: ConsoleGate;

  constructor(resolver: PrincipalResolver, access: RoleAccess, gate: ConsoleGate) {
    this.resolver = resolver;
    this.access = access;
    this.gate = gate;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdmittedRequest>();
    const caller = await this.resolver.resolve(request);
    if (!this.admits(caller)) throw new ForbiddenException();
    await this.authorize(caller, request);
    return true;
  }

  protected abstract admits(caller: Caller): boolean;

  /**
   * The role check for an admitted caller, by its token's app; service accounts are never admitted here. A console
   * caller the gate admits stays on the request (`@CurrentAdmittedCaller()`).
   */
  protected async authorize(caller: Caller, request: AdmittedRequest): Promise<void> {
    if (caller.kind === 'portal-user') return this.access.requirePortalUser(caller);
    if (caller.kind === 'console-user') request.admitted = await this.gate.admitted(caller);
  }
}

/** `/api/v<N>/portal/*`: portal-client person tokens of portal users. */
@Injectable()
export class PortalGuard extends AudienceGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user';
  }
}

/**
 * Console routes open to every console user the console gate admits: console admins, and staff for whom
 * `self_service` is enabled.
 */
@Injectable()
export class ConsoleGuard extends AudienceGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'console-user';
  }
}

/**
 * The console's admin routes (`/api/v<N>/console/*` outside workspaces): console admins only (OpenFGA, not a Keycloak
 * role). Staff get 403 `platform-admin-required`, shown in place.
 */
@Injectable()
export class PlatformGuard extends ConsoleGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  protected override authorize(caller: Caller): Promise<void> {
    return this.gate.requirePlatformAdmin(caller);
  }
}

/**
 * `/api/v<N>/shared/*`: person tokens from the portal or the console client: a portal token needs portal user, a
 * console token the console gate.
 */
@Injectable()
export class SharedGuard extends AudienceGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user' || caller.kind === 'console-user';
  }
}

/**
 * `/internal/*`, the BFF-only routes: person tokens from the portal or the console client. No role is checked here:
 * sign-in is where a role is granted and checked, so its refusal is the login handler's.
 */
@Injectable()
export class InternalGuard extends AudienceGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user' || caller.kind === 'console-user';
  }

  protected override authorize(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Routes open to anonymous and person callers (the portal's flag list and hello-world): a request without an
 * `Authorization` header is admitted without a caller (`@OptionalCaller()` yields undefined) and never reaches OpenFGA.
 * Any header is checked as `SharedGuard` does, so a malformed or invalid token is still 401, an outage 503, a service
 * account 403, and a person their app's check refuses is refused as on a shared route.
 */
@Injectable()
export class OptionalSharedGuard extends SharedGuard {
  constructor(
    @Inject(PrincipalResolver) resolver: PrincipalResolver,
    @Inject(RoleAccess) access: RoleAccess,
    @Inject(ConsoleGate) gate: ConsoleGate,
  ) {
    super(resolver, access, gate);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CallerRequest>();
    if (request.headers['authorization'] === undefined) return true;
    return super.canActivate(context);
  }
}
