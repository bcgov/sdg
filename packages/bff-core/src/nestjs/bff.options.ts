import type { CallbackResult, OidcClientOptions } from '@repo/auth';
import type { Audience } from '@repo/server-core/forwarding';

import type { LoginHook } from '../auth/core-api-login.js';

export interface BffSessionOptions {
  /** The session cookie, e.g. `portal.sid`; each BFF has its own. */
  readonly cookieName: string;
  /** SESSION_SECRET: signs the cookie and, through HKDF with `keyInfo`, keys the stored payload's encryption. */
  readonly secret: string;
  /** The HKDF info string (e.g. `portal-session-store`); each BFF has its own, so rows never decrypt across BFFs. */
  readonly keyInfo: string;
  /** Idle lifetime: the cookie's Max-Age and the row's expiry, extended as the user stays active. */
  readonly ttlSeconds: number;
}

/**
 * The Nest application options every BFF app is created with, in its main.ts (`startService`) and in its tests:
 * `rawBody` keeps `req.rawBody`, so JSON and form bodies are forwarded byte for byte.
 */
export const BFF_APP_OPTIONS = { rawBody: true } as const;

/**
 * Where to send the browser when core-api refuses a sign-in (403). It runs after the pending session is ended (a
 * session that was already signed in is kept) and before the redirect, so it can also end the Keycloak session (console-api's not-authorized path).
 * `reason` is core-api's refusal reason (e.g. `console-closed`), undefined when its 403 named none (KTD15).
 */
export type LoginRefusal = (login: CallbackResult, reason: string | undefined) => Promise<string>;

export interface BffModuleOptions {
  /** The BFF's public base URL (APP_URL, no trailing slash): its origin, callback URL and error redirects. */
  readonly appUrl: string;
  /** Postgres URL of this BFF's own login; its `sessions` table lives in that login's schema. */
  readonly databaseUrl: string;
  readonly session: BffSessionOptions;
  /** This BFF's Keycloak client. The redirect URIs follow from `appUrl`. */
  readonly oidc: Omit<OidcClientOptions, 'redirectUri' | 'postLogoutRedirectUri'>;
  /** core-api's base URL (no trailing slash), for forwarding and the default `onLogin`. */
  readonly coreApiUrl: string;
  /** The audiences this BFF forwards (e.g. `['portal']`); `shared` is always forwarded too. */
  readonly audiences: readonly Audience[];
  /**
   * Forwarded GET paths that don't need a session (KTD2): with none, or one that just ended, the call goes to core-api
   * with no token instead of 401, and core-api's 401 to it doesn't end a session. Matched against the decoded,
   * normalized path without its query or a trailing slash (`/api/v1/shared/flags`); an IdP outage during a refresh
   * is still 503. None when omitted.
   */
  readonly optionalSessionPaths?: readonly string[];
  /**
   * Forwarded GET paths that never use the session (KTD12): the call goes to core-api with no token even when the
   * caller is signed in, and the session is neither read nor renewed, so an IdP or session store outage can't hide them.
   * `:param` matches one segment of letters, digits, `-` and `_` (`/api/v1/shared/services/:id`). Matched against the
   * path exactly as received, without its query; any other spelling needs a session as usual. None when omitted.
   */
  readonly publicPaths?: readonly string[];
  /** Runs after the code exchange. Defaults to core-api's `/internal/principals/login` (`createCoreApiLogin`). */
  readonly onLogin?: LoginHook;
  /** Runs when `onLogin` is refused. Defaults to `<appUrl>/?authError=access_denied`. */
  readonly onLoginRefused?: LoginRefusal;
}

/** The resolved `BffModuleOptions`. */
export const BFF_OPTIONS: unique symbol = Symbol('BFF_OPTIONS');
/** The `pg` Pool of the BFF's login, ended on application shutdown. */
export const SESSION_POOL: unique symbol = Symbol('SESSION_POOL');
/** The Drizzle `SessionDatabase` over SESSION_POOL; inject it for a readiness check. Tests override it with PGlite. */
export const SESSION_DATABASE: unique symbol = Symbol('SESSION_DATABASE');
/** The express-session store (a `PostgresSessionStore`). */
export const SESSION_STORE: unique symbol = Symbol('SESSION_STORE');
/** The `LoginHook` in effect (`onLogin` or the core-api default). */
export const LOGIN_HOOK: unique symbol = Symbol('LOGIN_HOOK');

/** The OpenAPI security scheme name the auth and forwarded routes declare; register it with `addSessionCookieAuth`. */
export const SESSION_SECURITY_SCHEME = 'session';
