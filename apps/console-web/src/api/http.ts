/**
 * How console-web reads a console-api answer other than success. The app acts on the kind, never on a status:
 * - `session-ended`: 401, the BFF has no session (or core-api refused its token and the BFF ended it): back to sign-in.
 * - `unavailable`: 503 (core-api or Keycloak down), 502/504 from the edge, or no answer at all: retry, stay put.
 * - `not-authorized`: core-api's 403 with an ejecting reason (`EJECTING_REFUSALS`): the caller may not use the console
 *   at all, so the not-authorized page with that reason (KTD10, KTD12).
 * - `forbidden`: any other 403 from core-api, e.g. `self-revoke` or `platform-admin-required`: not authorized for this
 *   action, shown in place.
 * - `blocked`: a 403 from the BFF's origin guard or the edge's WAF: nothing an administrator can fix but a reload.
 * - `not-found`, `conflict`, `invalid`: 404, 409 and 400, with the server's message.
 * Any refusal keeps core-api's machine-readable `reason` (e.g. `last-admin`, `change-in-progress`) when it has one.
 */
export type ApiErrorKind =
  | 'session-ended'
  | 'unavailable'
  | 'not-authorized'
  | 'forbidden'
  | 'blocked'
  | 'not-found'
  | 'conflict'
  | 'invalid'
  | 'unexpected';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;
  /** The server's own message(s), e.g. a 400's validation issues. */
  readonly reasons: readonly string[];
  /** core-api's machine-readable `reason` (KTD10), e.g. `self-revoke`; undefined when the body has none. */
  readonly reason: string | undefined;

  constructor(
    kind: ApiErrorKind,
    status: number | undefined,
    reasons: readonly string[] = [],
    { cause, reason }: { cause?: unknown; reason?: string } = {},
  ) {
    const detail = status === undefined ? kind : `${kind}, ${status}`;
    super(`console-api request failed (${detail})`, { cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.reasons = reasons;
    this.reason = reason;
  }
}

/** bff-core's origin guard (`OriginGuard`) refuses with this message; core-api's refusals never use it. */
export const ORIGIN_REFUSAL_MESSAGE = 'Cross-origin request refused';

const STATUS_KINDS: Readonly<Record<number, ApiErrorKind>> = {
  400: 'invalid',
  401: 'session-ended',
  404: 'not-found',
  409: 'conflict',
  502: 'unavailable',
  503: 'unavailable',
  504: 'unavailable',
};

/** A Nest error body's `message`, a string or a list of validation issues. */
function messagesOf(body: unknown): string[] {
  if (typeof body !== 'object' || body === null || !('message' in body)) return [];
  const { message } = body;
  if (typeof message === 'string') return [message];
  if (Array.isArray(message)) return message.filter((item): item is string => typeof item === 'string');
  return [];
}

/** core-api's `reason` beside a Nest error body's message (KTD10). */
function reasonOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('reason' in body)) return undefined;
  return typeof body.reason === 'string' ? body.reason : undefined;
}

/** The 403 reason that means the caller holds no console role at all (KTD10, KTD12). */
export const CONSOLE_ADMIN_REQUIRED = 'console-admin-required';

/**
 * core-api's 403 reasons that eject the caller from the console to the not-authorized page (KTD12): no console role,
 * or a staff member the console isn't enabled for or isn't open to right now (R10).
 */
export const EJECTING_REFUSALS: ReadonlySet<string> = new Set([
  CONSOLE_ADMIN_REQUIRED,
  'self-service-not-enabled',
  'console-closed',
]);

/**
 * Only core-api's Nest JSON 403 with an ejecting reason means "may not use the console"; any other from core-api is
 * `forbidden`, not authorized for this action. The origin guard's 403 names itself, and a 403 without a Nest body
 * comes from something in front of console-api (the edge's WAF).
 */
function forbiddenKind(body: unknown): ApiErrorKind {
  const isNestBody = typeof body === 'object' && body !== null && 'statusCode' in body && body.statusCode === 403;
  if (!isNestBody || messagesOf(body).includes(ORIGIN_REFUSAL_MESSAGE)) return 'blocked';
  const reason = reasonOf(body);
  return reason !== undefined && EJECTING_REFUSALS.has(reason) ? 'not-authorized' : 'forbidden';
}

async function readBody(response: Response): Promise<unknown> {
  // Always read the body: Chromium never finishes a request whose body is left unread.
  const text = await response.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export interface ApiRequest {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly body?: unknown;
}

/**
 * The one way console-web calls console-api: same-origin, so the session cookie goes along and the browser's Origin
 * satisfies the BFF's origin guard. Resolves the parsed JSON body (undefined for 204); rejects with an `ApiError`.
 */
export async function apiRequest(path: string, { method = 'GET', body }: ApiRequest = {}): Promise<unknown> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new ApiError('unavailable', undefined, [], { cause: error });
  }
  const parsed = await readBody(response);
  if (response.ok) return parsed;
  const kind = response.status === 403 ? forbiddenKind(parsed) : (STATUS_KINDS[response.status] ?? 'unexpected');
  throw new ApiError(kind, response.status, messagesOf(parsed), { reason: reasonOf(parsed) });
}

/** Narrows a caught error to the kinds the app reacts to. */
export function apiErrorKind(error: unknown): ApiErrorKind {
  return error instanceof ApiError ? error.kind : 'unexpected';
}
