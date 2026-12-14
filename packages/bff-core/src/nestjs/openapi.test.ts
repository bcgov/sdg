import { DocumentBuilder } from '@nestjs/swagger';
import { describe, expect, it } from 'vitest';

import { SESSION_SECURITY_SCHEME } from './bff.options.js';
import { addSessionCookieAuth } from './openapi.js';

describe('addSessionCookieAuth', () => {
  it('registers the session cookie security scheme on DocumentBuilder', () => {
    const builder = new DocumentBuilder();
    const result = addSessionCookieAuth(builder, 'portal.sid');
    expect(result).toBe(builder);
    expect(result.build().components?.securitySchemes).toEqual({
      [SESSION_SECURITY_SCHEME]: {
        type: 'apiKey',
        in: 'cookie',
        name: 'portal.sid',
      },
    });
  });
});
