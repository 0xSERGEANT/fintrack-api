import type { Budget } from '../domain/budget.js';

/** Storage of budgets, the only data budgets owns; implemented by the storage layer in task #2. */
export interface BudgetRepository {
    /** One budget per category and month: saving another replaces it. */
    save(budget: Budget): Promise<void>;
    findByMonth(month: string): Promise<readonly Budget[]>;
}
