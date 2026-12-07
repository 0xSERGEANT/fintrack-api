import type { Page, PageRequest } from '../../../common/domain/index.js';
import type { BudgetUsage } from '../domain/budget.js';

/** Injection token of the `SpendingReader` adapter. */
export const SPENDING_READER = Symbol('SpendingReader');

/**
 * Budgets with what was spent against them, read from budgets and transactions together. A
 * reader port (rule B3): query methods only, so budgets does not import transactions.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface SpendingReader {
    /**
     * One page of the user's budgets of a month, ordered by category ID, each with the sum of
     * the category's expenses in `[month start, next month start)` UTC on accounts of the
     * budget's currency, in one query. Transfers are not expenses.
     */
    budgetUsage(userId: string, month: string, page: PageRequest): Promise<Page<BudgetUsage>>;
}
