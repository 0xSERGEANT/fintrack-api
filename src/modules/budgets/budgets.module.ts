import { Module } from '@nestjs/common';
import { provideAdapter } from '../../common/index.js';
import { MemoryBudgetRepository } from './adapters/memory/memory-budget.repository.js';
import { MemoryCategoryKindReader } from './adapters/memory/memory-category-kind.reader.js';
import { MemorySpendingReader } from './adapters/memory/memory-spending.reader.js';
import { PostgresBudgetRepository } from './adapters/postgres/postgres-budget.repository.js';
import { PostgresCategoryKindReader } from './adapters/postgres/postgres-category-kind.reader.js';
import { PostgresSpendingReader } from './adapters/postgres/postgres-spending.reader.js';
import { BudgetsService } from './budgets.service.js';
import { BudgetsController } from './http/budgets.controller.js';
import { BUDGET_REPOSITORY } from './ports/budget.repository.js';
import { CATEGORY_KIND_READER } from './ports/category-kind.reader.js';
import { SPENDING_READER } from './ports/spending.reader.js';

@Module({
    controllers: [BudgetsController],
    providers: [
        BudgetsService,
        provideAdapter(BUDGET_REPOSITORY, {
            memory: MemoryBudgetRepository,
            postgres: PostgresBudgetRepository,
        }),
        provideAdapter(CATEGORY_KIND_READER, {
            memory: MemoryCategoryKindReader,
            postgres: PostgresCategoryKindReader,
        }),
        provideAdapter(SPENDING_READER, {
            memory: MemorySpendingReader,
            postgres: PostgresSpendingReader,
        }),
    ],
})
export class BudgetsModule {}
