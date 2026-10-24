import type { User } from '../domain/user.js';

/**
 * Storage of the user; implemented by the storage layer in task #2.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface UserRepository {
    findById(id: string): Promise<User | null>;
    findByEmail(email: string): Promise<User | null>;
}
