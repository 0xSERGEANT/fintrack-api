import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest } from '../../../../common/index.js';
import { MemoryDatabase, pageByNewest } from '../../../../storage/index.js';
import type { Transaction } from '../../domain/transaction.js';
import type {
    TransactionFilter,
    TransactionRepository,
} from '../../ports/transaction.repository.js';

@Injectable()
export class MemoryTransactionRepository implements TransactionRepository {
    constructor(private readonly db: MemoryDatabase) {}

    add(transaction: Transaction): Promise<void> {
        this.db.transactions.set(transaction.id, {
            id: transaction.id,
            accountId: transaction.accountId,
            categoryId: transaction.categoryId,
            amountMinor: transaction.amount.amountMinor,
            occurredAt: transaction.occurredAt,
            note: transaction.note,
        });
        return Promise.resolve();
    }

    list(userId: string, filter: TransactionFilter, page: PageRequest): Promise<Page<Transaction>> {
        const currencies = new Map(
            [...this.db.accounts.values()]
                .filter((account) => account.userId === userId)
                .map((account) => [account.id, account.currency]),
        );
        const rows = [...this.db.transactions.values()].filter(
            (row) =>
                currencies.has(row.accountId) &&
                (filter.accountId === undefined || row.accountId === filter.accountId),
        );
        const { items, nextCursor } = pageByNewest(rows, page);
        return Promise.resolve({
            items: items.map((row) => ({
                id: row.id,
                accountId: row.accountId,
                categoryId: row.categoryId,
                amount: Money.of(row.amountMinor, currencies.get(row.accountId) ?? ''),
                occurredAt: row.occurredAt,
                note: row.note,
            })),
            nextCursor,
        });
    }
}
