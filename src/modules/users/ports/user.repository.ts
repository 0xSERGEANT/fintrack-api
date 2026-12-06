import type { User } from '../domain/user.js';

/** Injection token of the `UserRepository` adapter. */
export const USER_REPOSITORY = Symbol('UserRepository');

/**
 * Storage of the user. The memory adapter keeps it in the shared in-memory database, the
 * postgres adapter in the `users` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface UserRepository {
    findById(id: string): Promise<User | null>;
    findByEmail(email: string): Promise<User | null>;
    save(user: User): Promise<void>;
}
