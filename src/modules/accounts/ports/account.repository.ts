import type { Account } from '../domain/account.js';

/**
 * Storage of accounts; implemented by the storage layer in task #2.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface AccountRepository {
    findAll(): Promise<readonly Account[]>;
    findById(id: string): Promise<Account | null>;
    save(account: Account): Promise<void>;
}
