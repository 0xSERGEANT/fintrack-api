import { Inject, Injectable } from '@nestjs/common';
import { UnauthenticatedError } from '../../common/index.js';
import { UsersService } from '../users/index.js';
import { type AccessTokenView, toAccessTokenView } from './domain/access-token.js';
import { TOKEN_SIGNER, type TokenSigner } from './ports/token-signer.js';

/** Sign-in: the user's credentials are exchanged for an access token. */
@Injectable()
export class AuthService {
    constructor(
        private readonly users: UsersService,
        @Inject(TOKEN_SIGNER) private readonly tokens: TokenSigner,
    ) {}

    async login(email: string, password: string): Promise<AccessTokenView> {
        const user = await this.users.verifyCredentials(email, password);
        if (user === null) {
            // One message for a wrong email and a wrong password.
            throw new UnauthenticatedError('invalid_credentials', 'Invalid email or password');
        }
        return toAccessTokenView(await this.tokens.sign(user.id));
    }

    /** The user ID of a valid token, or null. */
    verify(token: string): Promise<string | null> {
        return this.tokens.verify(token);
    }
}
