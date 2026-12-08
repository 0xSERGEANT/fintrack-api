import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig, UnauthenticatedError } from '../../common/index.js';
import { normalizeEmail, type User, toUserView, type UserView } from './domain/user.js';
import { PASSWORD_HASHER, type PasswordHasher } from './ports/password-hasher.js';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository.js';

/**
 * The single user: created from the seed in the configuration when missing (there is no
 * sign-up), found by credentials for auth and by ID for `GET /users/me`.
 */
@Injectable()
export class UsersService implements OnModuleInit {
    /** A hash to verify against when the email is unknown, so both failures take the same time. */
    private unknownUserHash: Promise<string> | undefined;

    constructor(
        @Inject(USER_REPOSITORY) private readonly users: UserRepository,
        @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
        @Inject(APP_CONFIG) private readonly config: AppConfig,
    ) {}

    async onModuleInit(): Promise<void> {
        const email = normalizeEmail(this.config.seedUser.email);
        if ((await this.users.findByEmail(email)) === null) {
            const passwordHash = await this.hasher.hash(this.config.seedUser.password);
            await this.users.save({ id: randomUUID(), email, passwordHash });
        }
    }

    /** The user with these credentials, or null; the caller cannot tell a wrong email from a wrong password. */
    async verifyCredentials(email: string, password: string): Promise<User | null> {
        const user = await this.users.findByEmail(normalizeEmail(email));
        this.unknownUserHash ??= this.hasher.hash(randomUUID());
        const matches = await this.hasher.verify(
            user?.passwordHash ?? (await this.unknownUserHash),
            password,
        );
        return user !== null && matches ? user : null;
    }

    async view(id: string): Promise<UserView> {
        const user = await this.users.findById(id);
        if (user === null) {
            throw new UnauthenticatedError('invalid_token', 'The token belongs to no user');
        }
        return toUserView(user);
    }
}
