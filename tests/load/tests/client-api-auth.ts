import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

import { baseUrl } from '../lib/config.ts';
import { clientCookieData } from '../utils/cookies.ts';

const BASE_URL = baseUrl();

// Signed in only when load.setup.ts wrote utils/client-auth.json; CI runs signed out.
const SIGNED_IN = clientCookieData.cookies.length > 0;

export default class ClientAuthAPIs {
  /**
   * The BFF's login answers 302 to BC Gov SSO. The redirect is not followed: load tests stop at SDG and never send
   * traffic to the shared loginproxy.
   */
  loginEndpoint = () => {
    const response = http.get(`${BASE_URL}/api/auth/login`, {
      redirects: 0,
      responseCallback: http.expectedStatuses(302),
    });
    // Status 0: no HTTP answer at all (DNS, TLS, connection refused)
    if (response.status === 0) {
      exec.test.abort(`clientAuthLoginEndpoint failed to load: ${response.error}`);
    }
    check(response, {
      'clientAuthLoginEndpoint redirects to BC Gov SSO': (res) =>
        res.status === 302 && /^https:\/\/[^/]*loginproxy\.gov\.bc\.ca\//.test(res.headers['Location'] ?? ''),
    });
  };

  /**
   * /api/auth/me answers 200 with a session and 401 without one (the portal reads a 401 as "session ended").
   */
  meEndpoint = () => {
    const expected = SIGNED_IN ? 200 : 401;
    const response = http.get(`${BASE_URL}/api/auth/me`, {
      responseCallback: http.expectedStatuses(expected),
    });
    if (response.status === 0) {
      exec.test.abort(`clientAuthMeEndpoint failed to load: ${response.error}`);
    }
    check(response, {
      [`clientAuthMeEndpoint returns status ${expected}`]: (res) => res.status === expected,
    });
  };
}
