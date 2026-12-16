import type { Money } from '../kernel/money.js';
import type { Page, PageRequest } from '../kernel/pagination.js';
import type { Account, AccountWithBalance } from '../domain/account.js';

/**
 * Balances of accounts, which follow their transactions and transfers (ADR 0016). A reader port:
 * query methods only, implemented by storage, so accounts does not import the modules that own those movements.
 * @public A port: the application implements it and passes it in.
 */
export interface BalanceReader {
    balanceOf(account: Account): Promise<Money>;
    /** One page of the user's accounts, in ID order, with every balance read in one query. */
    listWithBalances(userId: string, page: PageRequest): Promise<Page<AccountWithBalance>>;
}
