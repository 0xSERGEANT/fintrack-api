import type { Money } from '../../../common/domain/index.js';

/** A spending limit for one expense category in one calendar month (UTC). */
export interface Budget {
    readonly id: string;
    readonly categoryId: string;
    /** `YYYY-MM`; the month runs from its first day to the first day of the next month, in UTC. */
    readonly month: string;
    readonly limit: Money;
}

/** A budget next to what was spent: the sum of the category's expenses in the month, transfers excluded. */
export interface BudgetUsage {
    readonly budget: Budget;
    readonly spent: Money;
}
