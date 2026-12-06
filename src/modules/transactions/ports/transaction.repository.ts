import type { Page, PageRequest } from '../../../common/domain/index.js';
import type { Transaction } from '../domain/transaction.js';

/** Injection token of the `TransactionRepository` adapter. */
export const TRANSACTION_REPOSITORY = Symbol('TransactionRepository');

/**
 * The filter of TransactionRepository.list.
 * @public Part of a port that adapters implement.
 */
export interface TransactionFilter {
    readonly accountId?: string | undefined;
}

/**
 * Storage of transactions. A transaction belongs to the user through its account, so a list is
 * of the user's accounts only. The memory adapter keeps them in the shared in-memory database,
 * the postgres adapter in the `transactions` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface TransactionRepository {
    add(transaction: Transaction): Promise<void>;
    /** One page, newest first (`occurredAt`, then `id`, descending). */
    list(userId: string, filter: TransactionFilter, page: PageRequest): Promise<Page<Transaction>>;
}
