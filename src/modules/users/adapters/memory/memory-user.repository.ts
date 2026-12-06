import { Injectable } from '@nestjs/common';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { User } from '../../domain/user.js';
import type { UserRepository } from '../../ports/user.repository.js';

@Injectable()
export class MemoryUserRepository implements UserRepository {
    constructor(private readonly db: MemoryDatabase) {}

    findById(id: string): Promise<User | null> {
        return Promise.resolve(this.db.users.get(id) ?? null);
    }

    findByEmail(email: string): Promise<User | null> {
        for (const user of this.db.users.values()) {
            if (user.email === email) {
                return Promise.resolve(user);
            }
        }
        return Promise.resolve(null);
    }

    save(user: User): Promise<void> {
        this.db.users.set(user.id, user);
        return Promise.resolve();
    }
}
