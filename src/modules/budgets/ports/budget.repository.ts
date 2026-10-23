import type { Budget } from '../domain/budget.js';

/**
 * Storage of budgets, the only data budgets owns; implemented by the storage layer in task #2.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface BudgetRepository {
    /** One budget per category and month: saving another replaces it. */
    save(budget: Budget): Promise<void>;
    findByMonth(month: string): Promise<readonly Budget[]>;
}
