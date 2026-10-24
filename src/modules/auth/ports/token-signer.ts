import type { AccessToken } from '../domain/access-token.js';

/**
 * Issues and verifies access tokens (JWT in task #2), so domain code never sees the library.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface TokenSigner {
    sign(userId: string): Promise<AccessToken>;
    /** The user ID of a valid token, or null for an invalid or expired one. */
    verify(token: string): Promise<string | null>;
}
