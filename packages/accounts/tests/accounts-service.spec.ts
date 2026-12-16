import { describe, expect, it } from 'vitest';
import {
    type Account,
    type AccountRepository,
    type BalanceReader,
    createAccountsService,
    MAX_MINOR,
    Money,
    openAccount,
    TransactionRunner,
} from '../src/index.js';

const USER = '00000000-0000-4000-8000-000000000001';

class Runner extends TransactionRunner {
    runs = 0;

    run<T>(work: () => Promise<T>): Promise<T> {
        this.runs += 1;
        return work();
    }
}

/** The service over fakes: no database, no container, only the public contract. */
function serviceOver(account: Account, balance: bigint) {
    const archived: string[] = [];
    const accounts: AccountRepository = {
        findById: (userId, id) =>
            Promise.resolve(userId === account.userId && id === account.id ? account : null),
        add: () => Promise.resolve(),
        markArchived: (_userId, id) => {
            archived.push(id);
            return Promise.resolve();
        },
    };
    const balances: BalanceReader = {
        balanceOf: () => Promise.resolve(Money.of(balance, account.currency)),
        listWithBalances: () =>
            Promise.resolve({
                items: [{ account, balance: Money.of(balance, account.currency) }],
                nextCursor: null,
            }),
    };
    const runner = new Runner();
    return { service: createAccountsService({ accounts, balances, runner }), archived, runner };
}

describe('T5-AC-7 the accounts library with fake dependencies', () => {
    const account = openAccount(USER, 'Cash', 'UAH');

    it('lists accounts with the balances that the reader gives', async () => {
        const { service } = serviceOver(account, 700n);

        const page = await service.list(USER, { limit: 10 });

        expect(page.items[0]?.balance).toEqual({ amountMinor: '700', currency: 'UAH' });
    });

    it('archives only an account with a zero balance, in one unit', async () => {
        const full = serviceOver(account, 1n);
        const empty = serviceOver(account, 0n);

        await expect(full.service.archive(USER, account.id)).rejects.toMatchObject({
            code: 'account_balance_not_zero',
        });
        await empty.service.archive(USER, account.id);

        expect(full.archived).toEqual([]);
        expect(empty.archived).toEqual([account.id]);
        expect(empty.runner.runs).toBe(1);
    });

    it('refuses a movement that takes the balance out of range', async () => {
        const { service } = serviceOver(account, MAX_MINOR);

        await expect(service.requireRoom(account, 1n)).rejects.toMatchObject({
            code: 'balance_out_of_range',
        });
        await expect(service.requireRoom(account, -1n)).resolves.toBeUndefined();
    });

    it('does not know an account of another user', async () => {
        const { service } = serviceOver(account, 0n);

        await expect(service.requireActive('someone else', account.id)).rejects.toMatchObject({
            code: 'account_not_found',
        });
    });
});
