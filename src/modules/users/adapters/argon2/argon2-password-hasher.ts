import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import type { PasswordHasher } from '../../ports/password-hasher.js';

/** argon2id with the library's defaults, which follow the OWASP minimum. */
@Injectable()
export class Argon2PasswordHasher implements PasswordHasher {
    hash(password: string): Promise<string> {
        return argon2.hash(password, { type: argon2.argon2id });
    }

    async verify(passwordHash: string, password: string): Promise<boolean> {
        try {
            return await argon2.verify(passwordHash, password);
        } catch {
            // A malformed hash is a failed check, not a server error.
            return false;
        }
    }
}
