import type { Transaction } from '../domain/transaction.js';

export interface TransactionFilter {
    readonly accountId?: string;
}

/** Storage of transactions; implemented by the storage layer in task #2. */
export interface TransactionRepository {
    add(transaction: Transaction): Promise<void>;
    list(filter: TransactionFilter): Promise<readonly Transaction[]>;
}
