/** Public API of the transactions module; other modules import only from here (rule B1). */
export type { Transaction } from './domain/transaction.js';
export type { TransactionFilter, TransactionRepository } from './ports/transaction.repository.js';
export { TransactionsModule } from './transactions.module.js';
