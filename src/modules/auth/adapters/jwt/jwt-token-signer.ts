import { jwtVerify, SignJWT } from 'jose';
import type { AccessToken } from '../../domain/access-token.js';
import type { TokenSigner } from '../../ports/token-signer.js';

const ALGORITHM = 'HS256';

/** HS256 tokens whose subject is the user ID; they expire after `ttlSeconds`. */
export class JwtTokenSigner implements TokenSigner {
    private readonly key: Uint8Array;

    constructor(
        secret: string,
        private readonly ttlSeconds: number,
    ) {
        this.key = new TextEncoder().encode(secret);
    }

    async sign(userId: string): Promise<AccessToken> {
        const issuedAt = Math.floor(Date.now() / 1000);
        const expiresAt = issuedAt + this.ttlSeconds;
        const token = await new SignJWT({})
            .setProtectedHeader({ alg: ALGORITHM })
            .setSubject(userId)
            .setIssuedAt(issuedAt)
            .setExpirationTime(expiresAt)
            .sign(this.key);
        return { token, expiresAt: new Date(expiresAt * 1000) };
    }

    async verify(token: string): Promise<string | null> {
        try {
            // Only HS256 is accepted, so a token cannot choose a weaker algorithm.
            const { payload } = await jwtVerify(token, this.key, { algorithms: [ALGORITHM] });
            return payload.sub ?? null;
        } catch {
            return null;
        }
    }
}
