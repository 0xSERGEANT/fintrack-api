import { type Account, type AccountView, openAccount, toAccountView } from './domain/account.js';
import { ConflictError, NotFoundError } from './kernel/errors.js';
import { MAX_MINOR, MIN_MINOR, Money } from './kernel/money.js';
import { type PageQuery, type Page, pageRequestOf } from './kernel/pagination.js';
import type { TransactionRunner } from './kernel/transaction-runner.js';
import type { AccountRepository } from './ports/account.repository.js';
import type { BalanceReader } from './ports/balance.reader.js';

/**
 * Use cases of the accounts module (S3, S4). transactions and transfers depend on it to check
 * that an account exists and is active.
 */
export class AccountsService {
    constructor(
        private readonly accounts: AccountRepository,
        private readonly balances: BalanceReader,
        private readonly runner: TransactionRunner,
    ) {}

    /** S3: the user's accounts with balances; one query, whatever the number of accounts. */
    async list(userId: string, query: PageQuery): Promise<Page<AccountView>> {
        const page = await this.balances.listWithBalances(userId, pageRequestOf(query, ['id']));
        return { items: page.items.map(toAccountView), nextCursor: page.nextCursor };
    }

    /** S3: a new account has no movements, so its balance is zero. */
    create(userId: string, input: { name: string; currency: string }): Promise<AccountView> {
        return this.runner.run(async () => {
            const account = openAccount(userId, input.name, input.currency);
            await this.accounts.add(account);
            return toAccountView({ account, balance: Money.zero(account.currency) });
        });
    }

    /**
     * S4: archives an account whose balance is zero. Repeating it changes nothing. The check and
     * the write are one unit, so no movement slips in between (ADR 0010).
     */
    archive(userId: string, id: string): Promise<void> {
        return this.runner.run(async () => {
            const account = await this.get(userId, id);
            if (account.archivedAt !== null) {
                return;
            }
            if (!(await this.balances.balanceOf(account)).isZero()) {
                throw new ConflictError(
                    'account_balance_not_zero',
                    'An account with a non-zero balance cannot be archived',
                );
            }
            await this.accounts.markArchived(userId, id, new Date());
        });
    }

    /**
     * For transactions and transfers: the user's account, which must exist (404) and take
     * movements (409 when archived). Call it inside the transaction of the write (ADR 0010).
     */
    async requireActive(userId: string, id: string): Promise<Account> {
        const account = await this.get(userId, id);
        if (account.archivedAt !== null) {
            throw new ConflictError('account_archived', `Account ${id} is archived`);
        }
        return account;
    }

    /**
     * For transactions and transfers: the movement `change` (minor units, negative takes money
     * out) must not take the balance outside the range of the amount (409), because a balance
     * that no answer can show would break every read of the account. Call it inside the
     * transaction of the write, after `requireActive`.
     */
    async requireRoom(account: Account, change: bigint): Promise<void> {
        const after = (await this.balances.balanceOf(account)).amountMinor + change;
        if (after < MIN_MINOR || after > MAX_MINOR) {
            throw new ConflictError(
                'balance_out_of_range',
                `The movement takes the balance of account ${account.id} out of range`,
            );
        }
    }

    private async get(userId: string, id: string): Promise<Account> {
        const account = await this.accounts.findById(userId, id);
        if (account === null) {
            throw new NotFoundError('account_not_found', `Account ${id} does not exist`);
        }
        return account;
    }
}

/** What the library needs from outside; it creates none of them (ADR 0015). */
export interface AccountsDependencies {
    readonly accounts: AccountRepository;
    readonly balances: BalanceReader;
    readonly runner: TransactionRunner;
}

export function createAccountsService(dependencies: AccountsDependencies): AccountsService {
    return new AccountsService(dependencies.accounts, dependencies.balances, dependencies.runner);
}
