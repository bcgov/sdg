import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

import type { RoleName } from '../authz/roles.js';
import type { Caller, CallerRequest } from './caller.js';
import { PrincipalResolver } from './principal.resolver.js';
import { RoleAccess } from './role-access.js';

/** The role each person caller kind needs on its own app's routes (KTD9). */
const ROLE_BY_KIND: Readonly<Partial<Record<Caller['kind'], RoleName>>> = {
  'portal-user': 'portal-user',
  'console-user': 'console-admin',
};

/**
 * Authorizes after `PrincipalResolver` verified the token (401/503 come from the resolver): 403 when the caller is not
 * of this guard's audience, then the role check against OpenFGA (`RoleAccess`, KTD9) when the guard requires one. The
 * caller stays on the request (`@CurrentCaller()`).
 */
export abstract class AudienceGuard implements CanActivate {
  private readonly resolver: PrincipalResolver;
  private readonly access: RoleAccess;

  constructor(resolver: PrincipalResolver, access: RoleAccess) {
    this.resolver = resolver;
    this.access = access;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const caller = await this.resolver.resolve(context.switchToHttp().getRequest<CallerRequest>());
    if (!this.admits(caller)) throw new ForbiddenException();
    const role = this.requiredRole(caller);
    if (role !== undefined) await this.access.require(caller, role);
    return true;
  }

  protected abstract admits(caller: Caller): boolean;

  /** The role the caller must hold, by its token's audience; undefined when the route checks none. */
  protected requiredRole(caller: Caller): RoleName | undefined {
    return ROLE_BY_KIND[caller.kind];
  }
}

/** `/api/v<N>/portal/*`: portal-client person tokens of portal users. */
@Injectable()
export class PortalGuard extends AudienceGuard {
  constructor(@Inject(PrincipalResolver) resolver: PrincipalResolver, @Inject(RoleAccess) access: RoleAccess) {
    super(resolver, access);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user';
  }
}

/** `/api/v<N>/console/*`: console-client person tokens of console admins (OpenFGA, not a Keycloak role). */
@Injectable()
export class ConsoleGuard extends AudienceGuard {
  constructor(@Inject(PrincipalResolver) resolver: PrincipalResolver, @Inject(RoleAccess) access: RoleAccess) {
    super(resolver, access);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'console-user';
  }
}

/**
 * `/api/v<N>/shared/*`: person tokens from the portal or the console client, each holding its own app's role: a portal
 * token needs portal user, a console token console admin.
 */
@Injectable()
export class SharedGuard extends AudienceGuard {
  constructor(@Inject(PrincipalResolver) resolver: PrincipalResolver, @Inject(RoleAccess) access: RoleAccess) {
    super(resolver, access);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user' || caller.kind === 'console-user';
  }
}

/**
 * `/internal/*`, the BFF-only routes: person tokens from the portal or the console client. No role is checked here:
 * sign-in is where a role is checked or granted, so its refusal is the login handler's.
 */
@Injectable()
export class InternalGuard extends AudienceGuard {
  constructor(@Inject(PrincipalResolver) resolver: PrincipalResolver, @Inject(RoleAccess) access: RoleAccess) {
    super(resolver, access);
  }

  protected admits(caller: Caller): boolean {
    return caller.kind === 'portal-user' || caller.kind === 'console-user';
  }

  protected override requiredRole(): undefined {
    return undefined;
  }
}

/**
 * Routes open to anonymous and person callers (the portal's flag list and hello-world): a request without an
 * `Authorization` header is admitted without a caller (`@OptionalCaller()` yields undefined) and never reaches OpenFGA.
 * Any header is checked as `SharedGuard` does, so a malformed or invalid token is still 401, an outage 503, a service
 * account 403, and a person without their app's role is refused as on a shared route.
 */
@Injectable()
export class OptionalSharedGuard extends SharedGuard {
  constructor(@Inject(PrincipalResolver) resolver: PrincipalResolver, @Inject(RoleAccess) access: RoleAccess) {
    super(resolver, access);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CallerRequest>();
    if (request.headers['authorization'] === undefined) return true;
    return super.canActivate(context);
  }
}
