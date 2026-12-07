import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest } from '../../../../common/index.js';
import { MemoryDatabase, pageById } from '../../../../storage/index.js';
import { type BudgetUsage, monthRange } from '../../domain/budget.js';
import type { SpendingReader } from '../../ports/spending.reader.js';

@Injectable()
export class MemorySpendingReader implements SpendingReader {
    constructor(private readonly db: MemoryDatabase) {}

    budgetUsage(userId: string, month: string, page: PageRequest): Promise<Page<BudgetUsage>> {
        const { from, to } = monthRange(month);
        const owned = [...this.db.budgets.values()]
            .filter(
                (row) =>
                    row.month === month &&
                    this.db.categories.get(row.categoryId)?.userId === userId,
            )
            // The category is unique within a month, so it is the key of the page.
            .map((row) => ({ ...row, id: row.categoryId, budgetId: row.id }));
        const { items, nextCursor } = pageById(owned, page);
        return Promise.resolve({
            items: items.map((row) => ({
                budget: {
                    id: row.budgetId,
                    categoryId: row.categoryId,
                    month: row.month,
                    limit: Money.of(row.limitMinor, row.currency),
                },
                spent: Money.of(this.spent(row.categoryId, row.currency, from, to), row.currency),
            })),
            nextCursor,
        });
    }

    private spent(categoryId: string, currency: string, from: Date, to: Date): bigint {
        let sum = 0n;
        for (const row of this.db.transactions.values()) {
            const at = row.occurredAt.getTime();
            if (
                row.categoryId === categoryId &&
                at >= from.getTime() &&
                at < to.getTime() &&
                this.db.accounts.get(row.accountId)?.currency === currency
            ) {
                sum += row.amountMinor;
            }
        }
        return sum;
    }
}
