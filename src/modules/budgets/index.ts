/** Public API of the budgets module; other modules import only from here (rule B1). */
export { BudgetsModule } from './budgets.module.js';
export type { Budget, BudgetUsage } from './domain/budget.js';
export type { BudgetRepository } from './ports/budget.repository.js';
export type { ExpenseCategoryReader } from './ports/expense-category.reader.js';
export type { SpendingReader } from './ports/spending.reader.js';
