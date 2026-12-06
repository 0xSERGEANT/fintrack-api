import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryBalanceReader } from '../../src/modules/accounts/adapters/memory/memory-balance.reader.js';
import { MemoryDatabase } from '../../src/storage/index.js';

const USER = 'user-1';
const AT = new Date('2026-10-21T10:00:00Z');

/**
 * The reader of the memory adapters, against rows written the way the transactions and transfers
 * adapters write them. The scenarios of S6 and S7 check the same sums through HTTP.
 */
describe('T2-AC-1 memory balance reader', () => {
    let db: MemoryDatabase;
    let reader: MemoryBalanceReader;

    const account = (id: string, currency = 'UAH') => {
        const row = { id, userId: USER, name: id, currency, archivedAt: null };
        db.accounts.set(id, row);
        return row;
    };
    const category = (id: string, kind: 'income' | 'expense') =>
        db.categories.set(id, { id, userId: USER, name: id, kind });
    const movement = (id: string, accountId: string, categoryId: string, amountMinor: bigint) =>
        db.transactions.set(id, {
            id,
            accountId,
            categoryId,
            amountMinor,
            occurredAt: AT,
            note: null,
        });
    const transfer = (
        id: string,
        fromAccountId: string,
        toAccountId: string,
        amountMinor: bigint,
    ) => db.transfers.set(id, { id, fromAccountId, toAccountId, amountMinor, occurredAt: AT });

    beforeEach(() => {
        db = new MemoryDatabase();
        reader = new MemoryBalanceReader(db);
        category('salary', 'income');
        category('food', 'expense');
    });

    it('is zero for an account without movements, in the account currency', async () => {
        const cash = account('cash', 'USD');

        expect((await reader.balanceOf(cash)).toJSON()).toEqual({
            amountMinor: '0',
            currency: 'USD',
        });
    });

    it('adds income and incoming transfers, subtracts expenses and outgoing transfers', async () => {
        const cash = account('cash');
        const card = account('card');
        movement('t1', 'cash', 'salary', 10_000n);
        movement('t2', 'cash', 'food', 2_500n);
        transfer('x1', 'cash', 'card', 1_000n);
        transfer('x2', 'card', 'cash', 400n);

        expect((await reader.balanceOf(cash)).amountMinor).toBe(10_000n - 2_500n - 1_000n + 400n);
        expect((await reader.balanceOf(card)).amountMinor).toBe(1_000n - 400n);
    });

    it('can be negative, and exact beyond the safe integer range of a number', async () => {
        const cash = account('cash');
        movement('t1', 'cash', 'food', 100n);
        expect((await reader.balanceOf(cash)).amountMinor).toBe(-100n);

        movement('t2', 'cash', 'salary', 9_007_199_254_740_993n + 100n);
        expect((await reader.balanceOf(cash)).amountMinor).toBe(9_007_199_254_740_993n);
    });

    it('lists the balances of a page of accounts in one call, in ID order', async () => {
        account('b');
        account('a');
        account('c');
        movement('t1', 'a', 'salary', 5n);

        const first = await reader.listWithBalances(USER, { limit: 2, after: null });
        const second = await reader.listWithBalances(USER, { limit: 2, after: ['b'] });

        expect(first.items.map((item) => [item.account.id, item.balance.amountMinor])).toEqual([
            ['a', 5n],
            ['b', 0n],
        ]);
        expect(first.nextCursor).not.toBeNull();
        expect(second.items.map((item) => item.account.id)).toEqual(['c']);
        expect(second.nextCursor).toBeNull();
    });

    it("lists only the user's own accounts", async () => {
        account('mine');
        db.accounts.set('theirs', {
            id: 'theirs',
            userId: 'other',
            name: 'x',
            currency: 'UAH',
            archivedAt: null,
        });

        const page = await reader.listWithBalances(USER, { limit: 10, after: null });

        expect(page.items.map((item) => item.account.id)).toEqual(['mine']);
    });
});
