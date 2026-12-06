import type { Account } from '../domain/account.js';

/** Injection token of the `AccountRepository` adapter. */
export const ACCOUNT_REPOSITORY = Symbol('AccountRepository');

/**
 * Storage of accounts. Every lookup is by user too: another user's account is as unknown as one
 * that does not exist. The memory adapter keeps it in the shared in-memory database, the
 * postgres adapter in the `accounts` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface AccountRepository {
    findById(userId: string, id: string): Promise<Account | null>;
    add(account: Account): Promise<void>;
    markArchived(userId: string, id: string, at: Date): Promise<void>;
}
