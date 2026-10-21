import type { User } from '../domain/user.js';

/** Storage of the user; implemented by the storage layer in task #2. */
export interface UserRepository {
    findById(id: string): Promise<User | null>;
    findByEmail(email: string): Promise<User | null>;
}
