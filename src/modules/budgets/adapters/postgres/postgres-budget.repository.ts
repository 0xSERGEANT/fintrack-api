import { Injectable } from '@nestjs/common';
import { Money } from '../../../../common/index.js';
import { PrismaService } from '../../../../storage/index.js';
import type { Budget } from '../../domain/budget.js';
import type { BudgetRepository } from '../../ports/budget.repository.js';

@Injectable()
export class PostgresBudgetRepository implements BudgetRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** One upsert on the unique (category, month): the second limit replaces the first. */
    async save(budget: Budget): Promise<Budget> {
        const { categoryId, month, limit } = budget;
        const row = await this.prisma.db.budget.upsert({
            where: { categoryId_month: { categoryId, month } },
            create: {
                id: budget.id,
                categoryId,
                month,
                currency: limit.currency,
                limitMinor: limit.amountMinor,
            },
            update: { currency: limit.currency, limitMinor: limit.amountMinor },
        });
        return {
            id: row.id,
            categoryId: row.categoryId,
            month: row.month,
            limit: Money.of(row.limitMinor, row.currency),
        };
    }
}
