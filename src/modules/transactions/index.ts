/** Public API of the transactions module; other modules import only from here (rule B1). */
export { TransactionsModule } from './transactions.module.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { TransactionFilter, TransactionRepository } from './ports/transaction.repository.js';
