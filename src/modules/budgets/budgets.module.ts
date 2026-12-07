import { Module } from '@nestjs/common';
import { MemoryBudgetRepository } from './adapters/memory/memory-budget.repository.js';
import { MemoryCategoryKindReader } from './adapters/memory/memory-category-kind.reader.js';
import { MemorySpendingReader } from './adapters/memory/memory-spending.reader.js';
import { BudgetsService } from './budgets.service.js';
import { BudgetsController } from './http/budgets.controller.js';
import { BUDGET_REPOSITORY } from './ports/budget.repository.js';
import { CATEGORY_KIND_READER } from './ports/category-kind.reader.js';
import { SPENDING_READER } from './ports/spending.reader.js';

@Module({
    controllers: [BudgetsController],
    providers: [
        BudgetsService,
        { provide: BUDGET_REPOSITORY, useClass: MemoryBudgetRepository },
        { provide: CATEGORY_KIND_READER, useClass: MemoryCategoryKindReader },
        { provide: SPENDING_READER, useClass: MemorySpendingReader },
    ],
})
export class BudgetsModule {}
