import { Injectable } from '@nestjs/common';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { Account } from '../../domain/account.js';
import type { AccountRepository } from '../../ports/account.repository.js';

@Injectable()
export class MemoryAccountRepository implements AccountRepository {
    constructor(private readonly db: MemoryDatabase) {}

    findById(userId: string, id: string): Promise<Account | null> {
        const account = this.db.accounts.get(id);
        return Promise.resolve(account?.userId === userId ? account : null);
    }

    add(account: Account): Promise<void> {
        this.db.accounts.set(account.id, account);
        return Promise.resolve();
    }

    markArchived(userId: string, id: string, at: Date): Promise<void> {
        const account = this.db.accounts.get(id);
        if (account?.userId === userId) {
            this.db.accounts.set(id, { ...account, archivedAt: at });
        }
        return Promise.resolve();
    }
}
