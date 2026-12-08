import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest } from '../../../../common/index.js';
import { MemoryDatabase, pageById } from '../../../../storage/index.js';
import type { Account, AccountWithBalance } from '../../domain/account.js';
import type { BalanceReader } from '../../ports/balance.reader.js';

/**
 * Reads the movements from the shared in-memory database: income and incoming transfers add,
 * expenses and outgoing transfers subtract; a transaction's kind is its category's.
 */
@Injectable()
export class MemoryBalanceReader implements BalanceReader {
    constructor(private readonly db: MemoryDatabase) {}

    balanceOf(account: Account): Promise<Money> {
        return Promise.resolve(this.balance(account));
    }

    listWithBalances(userId: string, page: PageRequest): Promise<Page<AccountWithBalance>> {
        const owned = [...this.db.accounts.values()].filter((row) => row.userId === userId);
        const { items, nextCursor } = pageById(owned, page);
        return Promise.resolve({
            items: items.map((account) => ({ account, balance: this.balance(account) })),
            nextCursor,
        });
    }

    private balance(account: Account): Money {
        let sum = 0n;
        for (const row of this.db.transactions.values()) {
            if (row.accountId === account.id) {
                const income = this.db.categories.get(row.categoryId)?.kind === 'income';
                sum += income ? row.amountMinor : -row.amountMinor;
            }
        }
        for (const row of this.db.transfers.values()) {
            if (row.toAccountId === account.id) {
                sum += row.amountMinor;
            }
            if (row.fromAccountId === account.id) {
                sum -= row.amountMinor;
            }
        }
        return Money.of(sum, account.currency);
    }
}
