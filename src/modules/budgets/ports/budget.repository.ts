import type { Budget } from '../domain/budget.js';

/** Injection token of the `BudgetRepository` adapter. */
export const BUDGET_REPOSITORY = Symbol('BudgetRepository');

/**
 * Storage of budgets, the only data budgets owns. The memory adapter keeps them in the shared
 * in-memory database, the postgres adapter in the `budgets` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface BudgetRepository {
    /**
     * One budget per category and month: saving another replaces the limit and keeps the ID.
     * Returns the budget as stored.
     */
    save(budget: Budget): Promise<Budget>;
}
