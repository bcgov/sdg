import { vi } from 'vitest';

import { answerPublicServices, type PublicAnswer } from './published-services';

const UNAUTHORIZED: PublicAnswer = { status: 401, json: { statusCode: 401 } };

export function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

type Answered = Response | PublicAnswer | undefined;
type Answer = (path: string) => Answered | Promise<Answered>;

/**
 * portal-api over a stubbed `fetch`: `answer` first, then the published services, and 401 (signed out) for the rest.
 * Returns the paths asked for on the public services API, in order.
 */
export function stubServices(answer: Answer = () => undefined): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const path = urlOf(input);
      if (path.startsWith('/api/v1/shared/services')) asked.push(path);
      const answered = (await answer(path)) ?? answerPublicServices(path) ?? UNAUTHORIZED;
      return answered instanceof Response ? answered : Response.json(answered.json, { status: answered.status });
    }),
  );
  return asked;
}

/** The edge firewall's refusal: a 403 with no Nest body. */
export const blockedByEdge = (): Response => new Response('Forbidden', { status: 403 });
