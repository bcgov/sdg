/** Injection token for the `AuthzClient` (KTD5). The default test kit overrides it with an in-memory fake. */
export const AUTHZ_CLIENT: unique symbol = Symbol('AUTHZ_CLIENT');
