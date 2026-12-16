import type { Money, Page, PageRequest } from '../../../common/domain/index.js';
import type { Account, AccountWithBalance } from '../domain/account.js';

/** Injection token of the `BalanceReader` adapter. */
export const BALANCE_READER = Symbol('BalanceReader');

/**
 * Balances of accounts, which follow their transactions and transfers (ADR 0016). A reader port:
 * query methods only, implemented by storage, so accounts does not import the modules that own those movements.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface BalanceReader {
    balanceOf(account: Account): Promise<Money>;
    /** One page of the user's accounts, in ID order, with every balance read in one query. */
    listWithBalances(userId: string, page: PageRequest): Promise<Page<AccountWithBalance>>;
}
