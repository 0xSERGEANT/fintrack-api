import { Injectable } from '@nestjs/common';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { StatementAccountReader } from '../../ports/account.reader.js';

@Injectable()
export class MemoryStatementAccountReader implements StatementAccountReader {
    constructor(private readonly db: MemoryDatabase) {}

    findAccount(
        userId: string,
        accountId: string,
    ): Promise<{ readonly id: string; readonly currency: string } | null> {
        const account = this.db.accounts.get(accountId);
        return Promise.resolve(
            account?.userId === userId ? { id: account.id, currency: account.currency } : null,
        );
    }
}
