/** Public API of the transactions module; other modules import only from here (rule B1). */
export { TransactionsModule } from './transactions.module.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { TransactionFilter, TransactionRepository } from './ports/transaction.repository.js';
