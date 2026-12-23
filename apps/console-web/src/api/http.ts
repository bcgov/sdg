/**
 * How console-web reads a console-api answer other than success. The app acts on the kind, never on a status:
 * - `session-ended`: 401, the BFF has no session (or core-api refused its token and the BFF ended it): back to sign-in.
 * - `unavailable`: 503 (core-api or Keycloak down), 502/504 from the edge, or no answer at all: retry, stay put.
 * - `not-authorized`: core-api's 403 with an ejecting reason (`EJECTING_REFUSALS`): the caller may not use the console
 *   at all, so the not-authorized page with that reason.
 * - `forbidden`: any other 403 from core-api, e.g. `self-revoke` or `platform-admin-required`: not authorized for this
 *   action, shown in place.
 * - `blocked`: a 403 from the BFF's origin guard or the edge's WAF: nothing an administrator can fix but a reload.
 * - `not-found`, `conflict`, `invalid`: 404, 409 and 400, with the server's message.
 * Any refusal keeps core-api's machine-readable `reason` (e.g. `last-admin`, `change-in-progress`) when it has one,
 * and what it names as wrong: `missing` properties, blocking `services`, or a message for each of its `fields`.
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

/** A service a refusal names. */
export interface RefusedService {
  readonly id: string;
  readonly name: string;
}

interface ApiErrorDetails {
  readonly cause?: unknown;
  readonly reason?: string;
  readonly missing?: readonly string[];
  readonly services?: readonly RefusedService[];
  readonly fields?: Readonly<Record<string, string>>;
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;
  /** The server's own message(s), e.g. a 400's validation issues. */
  readonly reasons: readonly string[];
  /** core-api's machine-readable `reason`, e.g. `self-revoke`; undefined when the body has none. */
  readonly reason: string | undefined;
  /** The properties a 400 `service-incomplete` still needs; undefined when the body has no such list. */
  readonly missing: readonly string[] | undefined;
  /** The services behind a 409 `workspace-has-published-services`; undefined when the body has no such list. */
  readonly services: readonly RefusedService[] | undefined;
  /** The refused fields with a message each, e.g. a 409 `name-taken`; undefined when the body names none. */
  readonly fields: Readonly<Record<string, string>> | undefined;

  constructor(
    kind: ApiErrorKind,
    status: number | undefined,
    reasons: readonly string[] = [],
    { cause, reason, missing, services, fields }: ApiErrorDetails = {},
  ) {
    const detail = status === undefined ? kind : `${kind}, ${status}`;
    super(`console-api request failed (${detail})`, { cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.reasons = reasons;
    this.reason = reason;
    this.missing = missing;
    this.services = services;
    this.fields = fields;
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

/** core-api's `reason` beside a Nest error body's message. */
function reasonOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('reason' in body)) return undefined;
  return typeof body.reason === 'string' ? body.reason : undefined;
}

/** A refusal's `missing` property names; undefined unless every one is a string. */
function missingOf(body: unknown): string[] | undefined {
  if (typeof body !== 'object' || body === null || !('missing' in body)) return undefined;
  const { missing } = body;
  return Array.isArray(missing) && missing.every((item) => typeof item === 'string') ? missing : undefined;
}

function isRefusedService(value: unknown): value is RefusedService {
  if (typeof value !== 'object' || value === null || !('id' in value) || !('name' in value)) return false;
  return typeof value.id === 'string' && typeof value.name === 'string';
}

/** A refusal's `services`; undefined unless every one has an id and a name. */
function servicesOf(body: unknown): RefusedService[] | undefined {
  if (typeof body !== 'object' || body === null || !('services' in body)) return undefined;
  const { services } = body;
  return Array.isArray(services) && services.every(isRefusedService) ? services : undefined;
}

const isFieldMessages = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' && value !== null && Object.values(value).every((message) => typeof message === 'string');

/** A refusal's `fields`; undefined unless every one has a message. */
function fieldsOf(body: unknown): Record<string, string> | undefined {
  if (typeof body !== 'object' || body === null || !('fields' in body)) return undefined;
  return isFieldMessages(body.fields) ? body.fields : undefined;
}

/** The 403 reason that means the caller holds no console role at all. */
export const CONSOLE_ADMIN_REQUIRED = 'console-admin-required';

/**
 * core-api's 403 reasons that eject the caller from the console to the not-authorized page: no console role,
 * or a staff member the console isn't enabled for or isn't open to right now.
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
  throw new ApiError(kind, response.status, messagesOf(parsed), {
    reason: reasonOf(parsed),
    missing: missingOf(parsed),
    services: servicesOf(parsed),
    fields: fieldsOf(parsed),
  });
}

/** Narrows a caught error to the kinds the app reacts to. */
export function apiErrorKind(error: unknown): ApiErrorKind {
  return error instanceof ApiError ? error.kind : 'unexpected';
}
