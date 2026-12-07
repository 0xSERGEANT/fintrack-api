import { Inject, Injectable } from '@nestjs/common';
import {
    ConflictError,
    NotFoundError,
    type Page,
    type PageQuery,
    pageRequestOf,
    TransactionRunner,
} from '../../common/index.js';
import {
    type BudgetUsageView,
    type BudgetView,
    monthRange,
    newBudget,
    type SetBudgetInput,
    toBudgetUsageView,
    toBudgetView,
} from './domain/budget.js';
import { BUDGET_REPOSITORY, type BudgetRepository } from './ports/budget.repository.js';
import { CATEGORY_KIND_READER, type CategoryKindReader } from './ports/category-kind.reader.js';
import { SPENDING_READER, type SpendingReader } from './ports/spending.reader.js';

/**
 * Sets monthly limits and compares them with spending (S8). It imports no other domain module:
 * foreign data comes through its reader ports (rule B3).
 */
@Injectable()
export class BudgetsService {
    constructor(
        @Inject(BUDGET_REPOSITORY) private readonly budgets: BudgetRepository,
        @Inject(CATEGORY_KIND_READER) private readonly kinds: CategoryKindReader,
        @Inject(SPENDING_READER) private readonly spending: SpendingReader,
        private readonly runner: TransactionRunner,
    ) {}

    /** S8: sets the limit of an expense category for a month, replacing an earlier one. */
    set(userId: string, input: SetBudgetInput): Promise<BudgetView> {
        const budget = newBudget(input);
        return this.runner.run(async () => {
            const kind = await this.kinds.kindOf(userId, input.categoryId);
            if (kind === null) {
                throw new NotFoundError(
                    'category_not_found',
                    `Category ${input.categoryId} does not exist`,
                );
            }
            if (kind !== 'expense') {
                throw new ConflictError(
                    'category_not_expense',
                    'A budget limits an expense category, not an income one',
                );
            }
            return toBudgetView(await this.budgets.save(budget));
        });
    }

    /** S8: the budgets of a month with spent and remaining, one query for the whole page. */
    async usage(userId: string, month: string, query: PageQuery): Promise<Page<BudgetUsageView>> {
        monthRange(month);
        const page = await this.spending.budgetUsage(userId, month, pageRequestOf(query, ['id']));
        return { items: page.items.map(toBudgetUsageView), nextCursor: page.nextCursor };
    }
}
