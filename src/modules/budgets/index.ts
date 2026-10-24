/** Public API of the budgets module; other modules import only from here (rule B1). */
export { BudgetsModule } from './budgets.module.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { BudgetRepository } from './ports/budget.repository.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { ExpenseCategoryReader } from './ports/expense-category.reader.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { SpendingReader } from './ports/spending.reader.js';
