/** Injection token for the `AuthzClient`. The default test kit overrides it with an in-memory fake. */
export const AUTHZ_CLIENT: unique symbol = Symbol('AUTHZ_CLIENT');
