/** Public API of the budgets module; other modules import only from here (rule B1). */
export { BudgetsModule } from './budgets.module.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { BudgetRepository } from './ports/budget.repository.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { CategoryKindReader } from './ports/category-kind.reader.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { SpendingReader } from './ports/spending.reader.js';
