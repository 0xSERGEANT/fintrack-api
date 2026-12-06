import type { AccessToken } from '../domain/access-token.js';

/** Injection token of the `TokenSigner` adapter. */
export const TOKEN_SIGNER = Symbol('TokenSigner');

/**
 * Issues and verifies access tokens (JWT), so domain code never sees the library.
 * @public A port: the JWT adapter implements it.
 */
export interface TokenSigner {
    sign(userId: string): Promise<AccessToken>;
    /** The user ID of a valid token, or null for an invalid or expired one. */
    verify(token: string): Promise<string | null>;
}
