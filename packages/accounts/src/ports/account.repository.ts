import type { Account } from '../domain/account.js';

/**
 * Storage of accounts. Every lookup is by user too: another user's account is as unknown as one
 * that does not exist. The memory adapter keeps it in the shared in-memory database, the
 * postgres adapter in the `accounts` table.
 * @public A port: the application implements it and passes it in.
 */
export interface AccountRepository {
    findById(userId: string, id: string): Promise<Account | null>;
    add(account: Account): Promise<void>;
    markArchived(userId: string, id: string, at: Date): Promise<void>;
}
