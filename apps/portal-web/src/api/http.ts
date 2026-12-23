/**
 * How portal-web reads a portal-api answer other than success. The app acts on the kind, never on a status:
 * - `session-ended`: 401, the BFF has no session (it expired, or Keycloak refused its refresh and the BFF ended it):
 *   back to sign-in.
 * - `unavailable`: 503 (core-api or Keycloak down), 502/504 from the edge, or no answer at all: the screen's own
 *   error state, and the session is kept.
 * - `not-found`: 404, there is nothing at this address.
 * - `blocked`: a 403 that core-api didn't send, from the edge's firewall, e.g. for some punctuation in a search. The
 *   same request is always refused, so there is nothing to retry.
 * - `unexpected`: anything else.
 */
export type ApiErrorKind = 'session-ended' | 'unavailable' | 'not-found' | 'blocked' | 'unexpected';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | undefined;

  constructor(kind: ApiErrorKind, status: number | undefined, cause?: unknown) {
    const detail = status === undefined ? kind : `${kind}, ${status}`;
    super(`portal-api request failed (${detail})`, { cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
  }
}

const STATUS_KINDS: Readonly<Record<number, ApiErrorKind>> = {
  401: 'session-ended',
  404: 'not-found',
  502: 'unavailable',
  503: 'unavailable',
  504: 'unavailable',
};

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

/** core-api's and portal-api's errors are Nest bodies, which repeat the status; the edge's are not. */
const isNestBody = (body: unknown): boolean =>
  typeof body === 'object' && body !== null && 'statusCode' in body && typeof body.statusCode === 'number';

function kindOf(status: number, body: unknown, needsSession: boolean): ApiErrorKind {
  if (status === 403 && !isNestBody(body)) return 'blocked';
  if (status === 401 && !needsSession) return 'unexpected';
  return STATUS_KINDS[status] ?? 'unexpected';
}

export interface ApiRequest {
  readonly method?: 'GET' | 'POST';
  /** False for public data, whose 401 says nothing about the resident's session and must not end it. */
  readonly needsSession?: boolean;
}

/**
 * The one way portal-web calls portal-api for data: same-origin, so the session cookie goes along
 * and the browser's Origin satisfies the BFF's origin guard. Resolves the parsed body (undefined when empty; a body
 * that is not JSON comes back as its text); rejects with an `ApiError`.
 */
export async function apiRequest(
  path: string,
  { method = 'GET', needsSession = true }: ApiRequest = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, { method, credentials: 'same-origin', headers: { accept: 'application/json' } });
  } catch (error) {
    throw new ApiError('unavailable', undefined, error);
  }
  const parsed = await readBody(response);
  if (response.ok) return parsed;
  throw new ApiError(kindOf(response.status, parsed, needsSession), response.status);
}
