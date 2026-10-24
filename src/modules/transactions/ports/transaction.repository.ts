import type { Transaction } from '../domain/transaction.js';

/**
 * The filter of TransactionRepository.list.
 * @public Part of a port that an adapter implements in task #2, so nothing imports it yet.
 */
export interface TransactionFilter {
    readonly accountId?: string;
}

/**
 * Storage of transactions; implemented by the storage layer in task #2.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface TransactionRepository {
    add(transaction: Transaction): Promise<void>;
    list(filter: TransactionFilter): Promise<readonly Transaction[]>;
}
