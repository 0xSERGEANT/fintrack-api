import { Injectable } from '@nestjs/common';
import { Money } from '../../../../common/index.js';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { Budget } from '../../domain/budget.js';
import type { BudgetRepository } from '../../ports/budget.repository.js';

@Injectable()
export class MemoryBudgetRepository implements BudgetRepository {
    constructor(private readonly db: MemoryDatabase) {}

    save(budget: Budget): Promise<Budget> {
        const existing = [...this.db.budgets.values()].find(
            (row) => row.categoryId === budget.categoryId && row.month === budget.month,
        );
        const id = existing?.id ?? budget.id;
        this.db.budgets.set(id, {
            id,
            categoryId: budget.categoryId,
            month: budget.month,
            currency: budget.limit.currency,
            limitMinor: budget.limit.amountMinor,
        });
        return Promise.resolve({
            ...budget,
            id,
            limit: Money.of(budget.limit.amountMinor, budget.limit.currency),
        });
    }
}
