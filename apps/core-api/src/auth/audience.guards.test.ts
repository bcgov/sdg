import {
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { AuthError, claimsToAuthUser, type AuthUser, type JwtVerifier } from '@repo/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdmittedRequest } from './admitted-caller.decorator.js';
import {
  ConsoleGuard,
  InternalGuard,
  OptionalSharedGuard,
  PlatformGuard,
  PortalGuard,
  SharedGuard,
  type AudienceGuard,
} from './audience.guards.js';
import type { Caller, CallerRequest } from './caller.js';
import type { ConsoleGate } from './console-gate.js';
import { CurrentCaller } from './current-caller.decorator.js';
import { optionalCaller } from './optional-caller.decorator.js';
import { PrincipalResolver } from './principal.resolver.js';
import type { RoleAccess } from './role-access.js';

const user = claimsToAuthUser({ iss: 'https://idp.test', sub: 'someone' });
const callers = {
  portal: { kind: 'portal-user', user, token: 't' },
  console: { kind: 'console-user', user, token: 't' },
  service: { kind: 'service-account', user, token: 't', clientId: 'partner' },
} satisfies Record<string, Caller>;

/** A resolver that already verified the token as `caller`. */
function resolverFor(caller: Caller): PrincipalResolver {
  const resolver: Pick<PrincipalResolver, 'resolve'> = {
    resolve: (request: CallerRequest) => {
      request.caller = caller;
      return Promise.resolve(caller);
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the guards only call resolve().
  return resolver as PrincipalResolver;
}

/** A role check that admits every caller and records the role each guard asked for. */
function roleAccess(required: string[] = []): RoleAccess {
  const access: Pick<RoleAccess, 'requirePortalUser'> = {
    requirePortalUser: () => {
      required.push('portal-user');
      return Promise.resolve();
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the guards only call requirePortalUser().
  return access as RoleAccess;
}

const admittedConsoleCaller = { principalId: 'principal-1', platformAdmin: false };

/** A console gate that admits every caller and records which check each guard asked for. */
function consoleGate(required: string[] = []): ConsoleGate {
  const gate: Pick<ConsoleGate, 'admitted' | 'requirePlatformAdmin'> = {
    admitted: () => {
      required.push('console gate');
      return Promise.resolve(admittedConsoleCaller);
    },
    requirePlatformAdmin: () => {
      required.push('platform admin');
      return Promise.resolve();
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the guards only call these two.
  return gate as ConsoleGate;
}

function context(request: CallerRequest): ExecutionContext {
  const http = { getRequest: () => request };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the guards only read the HTTP request.
  return { switchToHttp: () => http } as unknown as ExecutionContext;
}

type GuardClass = new (resolver: PrincipalResolver, access: RoleAccess, gate: ConsoleGate) => AudienceGuard;

/** `allowed` with the role the guard then checked in OpenFGA (`none` when it checks none), or `forbidden`. */
async function verdict(Guard: GuardClass, caller: Caller): Promise<string> {
  const required: string[] = [];
  try {
    await new Guard(resolverFor(caller), roleAccess(required), consoleGate(required)).canActivate(
      context({ headers: {} }),
    );
    return `allowed, ${required.join(', ') || 'none'}`;
  } catch (error) {
    if (error instanceof ForbiddenException) return 'forbidden';
    throw error;
  }
}

describe('Audience guards (R9, KTD9, KTD12)', () => {
  it.each([
    ['PortalGuard', PortalGuard, { portal: 'allowed, portal-user', console: 'forbidden', service: 'forbidden' }],
    ['ConsoleGuard', ConsoleGuard, { portal: 'forbidden', console: 'allowed, console gate', service: 'forbidden' }],
    ['PlatformGuard', PlatformGuard, { portal: 'forbidden', console: 'allowed, platform admin', service: 'forbidden' }],
    [
      'SharedGuard',
      SharedGuard,
      { portal: 'allowed, portal-user', console: 'allowed, console gate', service: 'forbidden' },
    ],
    ['InternalGuard', InternalGuard, { portal: 'allowed, none', console: 'allowed, none', service: 'forbidden' }],
  ] as const)(
    '%s admits only its audience and checks its role by the token’s audience',
    async (_name, Guard, expected) => {
      const actual = {
        portal: await verdict(Guard, callers.portal),
        console: await verdict(Guard, callers.console),
        service: await verdict(Guard, callers.service),
      };
      expect(actual).toEqual(expected);
    },
  );

  it('Should leave the resolved caller on the request for the handler', async () => {
    const request: CallerRequest = { headers: {} };
    await new PortalGuard(resolverFor(callers.portal), roleAccess(), consoleGate()).canActivate(context(request));
    expect(request.caller).toBe(callers.portal);
  });

  it('Should leave the caller the console gate admitted on the request for the handler', async () => {
    const request: AdmittedRequest = { headers: {} };
    await new ConsoleGuard(resolverFor(callers.console), roleAccess(), consoleGate()).canActivate(context(request));
    expect(request.admitted).toBe(admittedConsoleCaller);
  });
});

const CLIENTS = { portal: 'sdg-portal', console: 'sdg-console' };
const ISS = 'https://idp.test';

/** A real resolver over a verifier that returns `claims`, or rejects with `error`. */
function guardVerifying(outcome: { claims: Record<string, unknown> } | { error: unknown }): {
  guard: OptionalSharedGuard;
  verify: ReturnType<typeof vi.fn>;
  required: string[];
} {
  const verify = vi.fn<(token: string) => Promise<AuthUser>>();
  if ('claims' in outcome) verify.mockResolvedValue(claimsToAuthUser(outcome.claims));
  else verify.mockRejectedValue(outcome.error);
  const verifier: JwtVerifier = { verify };
  const required: string[] = [];
  return {
    guard: new OptionalSharedGuard(
      new PrincipalResolver(verifier, CLIENTS),
      roleAccess(required),
      consoleGate(required),
    ),
    verify,
    required,
  };
}

const withAuthorization = (authorization: string): CallerRequest => ({ headers: { authorization } });

describe('OptionalSharedGuard (KTD3, R5, R12)', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should admit a request without an Authorization header as anonymous, without verifying or a role check', async () => {
    const { guard, verify, required } = guardVerifying({ claims: { iss: ISS, sub: 'resident-1', azp: 'sdg-portal' } });
    const request: CallerRequest = { headers: {} };
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
    expect(required).toEqual([]);
    expect(optionalCaller(context(request))).toBeUndefined();
  });

  it('Should admit a valid portal token with a portal-user caller', async () => {
    const { guard } = guardVerifying({ claims: { iss: ISS, sub: 'resident-1', azp: 'sdg-portal' } });
    const request = withAuthorization('Bearer a.b.c');
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(optionalCaller(context(request))).toMatchObject({
      kind: 'portal-user',
      token: 'a.b.c',
      user: { subject: 'resident-1' },
    });
  });

  it('Should apply the console gate to a valid console token, whatever its Keycloak roles (KTD12)', async () => {
    const { guard, required } = guardVerifying({
      claims: { iss: ISS, sub: 'idir-1', azp: 'sdg-console', client_roles: [] },
    });
    const request = withAuthorization('Bearer a.b.c');
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(optionalCaller(context(request))).toMatchObject({ kind: 'console-user' });
    expect(required).toEqual(['console gate']);
  });

  it('Should answer 403 to a service-account token', async () => {
    const { guard } = guardVerifying({
      claims: { iss: ISS, sub: 'svc-1', azp: 'partner-client', client_id: 'partner-client' },
    });
    await expect(guard.canActivate(context(withAuthorization('Bearer a.b.c')))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('Should answer 401 to a non-Bearer Authorization header', async () => {
    const { guard, verify } = guardVerifying({ claims: { iss: ISS, sub: 'resident-1', azp: 'sdg-portal' } });
    await expect(guard.canActivate(context(withAuthorization('Basic dXNlcjpwYXNz')))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(verify).not.toHaveBeenCalled();
  });

  it('Should answer 401 to an invalid token', async () => {
    const { guard } = guardVerifying({ error: new AuthError('invalid_token') });
    await expect(guard.canActivate(context(withAuthorization('Bearer a.b.c')))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('Should answer 503 when the signing keys cannot be fetched', async () => {
    const { guard } = guardVerifying({ error: new AuthError('verifier_unavailable') });
    await expect(guard.canActivate(context(withAuthorization('Bearer a.b.c')))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

function getCurrentCallerFactory(): (data: unknown, context: ExecutionContext) => Caller {
  class TestHost {
    endpoint(@CurrentCaller() _caller: Caller) {}
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- custom route argument metadata reflects the factory function.
  const meta = Reflect.getMetadata(ROUTE_ARGS_METADATA, TestHost, 'endpoint') as Record<
    string,
    { factory: (data: unknown, context: ExecutionContext) => Caller }
  >;
  const key = Object.keys(meta)[0];
  if (key === undefined || meta[key] === undefined) throw new Error('Missing parameter decorator factory');
  return meta[key].factory;
}

describe('CurrentCaller', () => {
  it('Should return the resolved caller from the request', () => {
    const factory = getCurrentCallerFactory();
    const request: CallerRequest = { headers: {}, caller: callers.portal };
    expect(factory(undefined, context(request))).toBe(callers.portal);
  });

  it('Should throw when used on a route without an audience guard (line 9)', () => {
    const factory = getCurrentCallerFactory();
    const request: CallerRequest = { headers: {} };
    expect(() => factory(undefined, context(request))).toThrow(
      '@CurrentCaller() used on a route without an audience guard',
    );
  });
});
