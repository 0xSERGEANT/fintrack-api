import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, Money, pageRequestOf, type PageRequest } from '../../src/common/index.js';
import type { Account } from '@fintrack/accounts';
import type { Category, CategoryKind } from '../../src/modules/categories/domain/category.js';
import type { Transaction } from '../../src/modules/transactions/domain/transaction.js';
import type { Transfer } from '../../src/modules/transfers/domain/transfer.js';
import type { User } from '../../src/modules/users/domain/user.js';
import { memoryStorage, type Ports, postgresStorage } from '../support/port-adapters.js';

/** IDs in the order the ports list them in. */
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (day: string): Date => new Date(`2026-${day}T12:00:00.000Z`);
const uah = (amount: bigint): Money => Money.of(amount, 'UAH');

const FIRST: PageRequest = { limit: 100, after: null };

const OWNER: User = { id: id(1), email: 'owner@example.com', passwordHash: 'hash-1' };
const OTHER: User = { id: id(2), email: 'other@example.com', passwordHash: 'hash-2' };

const account = (n: number, currency = 'UAH', userId = OWNER.id): Account => ({
    id: id(n),
    userId,
    name: `account ${String(n)}`,
    currency,
    archivedAt: null,
});

const category = (n: number, kind: CategoryKind, userId = OWNER.id): Category => ({
    id: id(n),
    userId,
    name: `category ${String(n)}`,
    kind,
});

/**
 * One contract, run on every storage: what the application relies on when it calls a port. A
 * port answers the same whichever adapter is behind it.
 */
describe.each([
    ['memory', memoryStorage()],
    ['postgres', postgresStorage()],
])('T3-AC-4 contract of the ports on %s', (_name, storage) => {
    let ports: Ports;

    // A: UAH, B: UAH, C: USD of the owner; D of the other user.
    const A = account(11);
    const B = account(12);
    const C = account(13, 'USD');
    const D = account(14, 'UAH', OTHER.id);
    const INCOME = category(21, 'income');
    const EXPENSE = category(22, 'expense');
    const THEIRS = category(23, 'expense', OTHER.id);

    beforeEach(async () => {
        ports = await storage.empty();
        await ports.users.save(OWNER);
        await ports.users.save(OTHER);
        // Added out of order: the lists must sort, not keep the order of insertion.
        for (const row of [C, A, D, B]) {
            await ports.accounts.add(row);
        }
        for (const row of [THEIRS, EXPENSE, INCOME]) {
            await ports.categories.add(row);
        }
    });

    afterAll(async () => {
        await storage.close();
    });

    async function spend(
        n: number,
        on: Account,
        of: Category,
        amount: bigint,
        occurredAt: Date,
        note: string | null = null,
    ): Promise<Transaction> {
        const row = {
            id: id(n),
            accountId: on.id,
            categoryId: of.id,
            amount: Money.of(amount, on.currency),
            occurredAt,
            note,
        };
        await ports.transactions.add(row);
        return row;
    }

    async function move(
        n: number,
        from: Account,
        to: Account,
        amount: bigint,
        occurredAt: Date,
    ): Promise<Transfer> {
        const row = {
            id: id(n),
            fromAccountId: from.id,
            toAccountId: to.id,
            amount: Money.of(amount, from.currency),
            occurredAt,
        };
        await ports.transfers.add(row);
        return row;
    }

    describe('users', () => {
        it('finds a saved user by ID and by email, and nothing else', async () => {
            expect(await ports.users.findById(OWNER.id)).toEqual(OWNER);
            expect(await ports.users.findByEmail(OTHER.email)).toEqual(OTHER);
            expect(await ports.users.findById(randomUUID())).toBeNull();
            expect(await ports.users.findByEmail('nobody@example.com')).toBeNull();
        });

        it('replaces a user that is saved again under the same ID', async () => {
            const changed = { ...OWNER, passwordHash: 'hash-3' };

            await ports.users.save(changed);

            expect(await ports.users.findByEmail(OWNER.email)).toEqual(changed);
        });
    });

    describe('accounts and balances', () => {
        it('shows an account to its owner only', async () => {
            expect(await ports.accounts.findById(OWNER.id, A.id)).toEqual(A);
            expect(await ports.accounts.findById(OTHER.id, A.id)).toBeNull();
            expect(await ports.accounts.findById(OWNER.id, randomUUID())).toBeNull();
        });

        it('archives an account of the owner only', async () => {
            await ports.accounts.markArchived(OTHER.id, A.id, at('10-01'));
            expect(await ports.accounts.findById(OWNER.id, A.id)).toEqual(A);

            await ports.accounts.markArchived(OWNER.id, A.id, at('10-02'));
            expect(await ports.accounts.findById(OWNER.id, A.id)).toEqual({
                ...A,
                archivedAt: at('10-02'),
            });
        });

        it('adds income and incoming transfers, subtracts expenses and outgoing ones', async () => {
            expect(await ports.balances.balanceOf(A)).toEqual(uah(0n));

            await spend(31, A, INCOME, 1000n, at('10-01'));
            await spend(32, A, EXPENSE, 300n, at('10-02'));
            await move(41, A, B, 200n, at('10-03'));
            await move(42, B, A, 50n, at('10-04'));

            expect(await ports.balances.balanceOf(A)).toEqual(uah(550n));
            expect(await ports.balances.balanceOf(B)).toEqual(uah(150n));
        });

        it('lists the accounts of the owner by ID, in pages, each with its balance', async () => {
            await spend(31, B, INCOME, 70n, at('10-01'));

            const first = await ports.balances.listWithBalances(OWNER.id, { ...FIRST, limit: 2 });
            expect(first.items).toEqual([
                { account: A, balance: uah(0n) },
                { account: B, balance: uah(70n) },
            ]);

            const next = pageRequestOf({ limit: 2, cursor: first.nextCursor ?? '' }, ['id']);
            expect(await ports.balances.listWithBalances(OWNER.id, next)).toEqual({
                items: [{ account: C, balance: Money.of(0n, 'USD') }],
                nextCursor: null,
            });
        });
    });

    describe('categories', () => {
        it('shows a category and its kind to its owner only', async () => {
            expect(await ports.categories.findById(OWNER.id, INCOME.id)).toEqual(INCOME);
            expect(await ports.categories.findById(OTHER.id, INCOME.id)).toBeNull();
            expect(await ports.categoryKinds.kindOf(OWNER.id, EXPENSE.id)).toBe('expense');
            expect(await ports.categoryKinds.kindOf(OWNER.id, THEIRS.id)).toBeNull();
            expect(await ports.categoryKinds.kindOf(OWNER.id, randomUUID())).toBeNull();
        });

        it('lists the categories of the owner by ID, in pages', async () => {
            const first = await ports.categories.list(OWNER.id, { ...FIRST, limit: 1 });
            expect(first.items).toEqual([INCOME]);

            const next = pageRequestOf({ limit: 1, cursor: first.nextCursor ?? '' }, ['id']);
            expect(await ports.categories.list(OWNER.id, next)).toEqual({
                items: [EXPENSE],
                nextCursor: null,
            });
        });
    });

    describe('transactions and transfers', () => {
        const KEYS = ['timestamp', 'id'] as const;

        it('lists transactions of the owner newest first, ties by ID, in pages', async () => {
            const old = await spend(31, A, EXPENSE, 10n, at('10-01'), 'bread');
            const tied = await spend(32, B, EXPENSE, 20n, at('10-02'));
            const newest = await spend(33, A, INCOME, 30n, at('10-02'));
            await spend(34, D, THEIRS, 40n, at('10-03'));

            const first = await ports.transactions.list(OWNER.id, {}, { ...FIRST, limit: 2 });
            expect(first.items).toEqual([newest, tied]);

            const next = pageRequestOf({ limit: 2, cursor: first.nextCursor ?? '' }, KEYS);
            expect(await ports.transactions.list(OWNER.id, {}, next)).toEqual({
                items: [old],
                nextCursor: null,
            });
        });

        it('filters transactions by account, and never shows those of another user', async () => {
            const own = await spend(31, A, EXPENSE, 10n, at('10-01'));
            await spend(32, B, EXPENSE, 20n, at('10-02'));
            await spend(33, D, THEIRS, 30n, at('10-03'));

            const onA = await ports.transactions.list(OWNER.id, { accountId: A.id }, FIRST);
            const onTheirs = await ports.transactions.list(OWNER.id, { accountId: D.id }, FIRST);

            expect(onA.items).toEqual([own]);
            expect(onTheirs.items).toEqual([]);
        });

        it('lists transfers of the owner newest first, in pages', async () => {
            const old = await move(41, A, B, 10n, at('10-01'));
            const newest = await move(42, B, A, 20n, at('10-02'));

            const first = await ports.transfers.list(OWNER.id, { ...FIRST, limit: 1 });
            expect(first.items).toEqual([newest]);

            const next = pageRequestOf({ limit: 1, cursor: first.nextCursor ?? '' }, KEYS);
            expect(await ports.transfers.list(OWNER.id, next)).toEqual({
                items: [old],
                nextCursor: null,
            });
            expect((await ports.transfers.list(OTHER.id, FIRST)).items).toEqual([]);
        });
    });

    describe('budgets', () => {
        const limit = (n: number, of: Category, amount: bigint, month = '2026-10') =>
            ports.budgets.save({ id: id(n), categoryId: of.id, month, limit: uah(amount) });

        it('keeps one budget per category and month: a second save replaces the limit', async () => {
            const first = await limit(51, EXPENSE, 500n);
            const second = await limit(52, EXPENSE, 700n);

            expect(first).toEqual({
                id: id(51),
                categoryId: EXPENSE.id,
                month: '2026-10',
                limit: uah(500n),
            });
            expect(second).toEqual({ ...first, limit: uah(700n) });
        });

        it('counts the spending of the UTC month in the currency of the budget', async () => {
            const budget = await limit(51, EXPENSE, 500n);
            await spend(31, A, EXPENSE, 1n, new Date('2026-09-30T23:59:59.999Z'));
            await spend(32, A, EXPENSE, 2n, new Date('2026-10-01T00:00:00.000Z'));
            await spend(33, B, EXPENSE, 4n, new Date('2026-10-31T23:59:59.999Z'));
            await spend(34, A, EXPENSE, 8n, new Date('2026-11-01T00:00:00.000Z'));
            await spend(35, C, EXPENSE, 16n, at('10-15'));

            expect(await ports.spending.budgetUsage(OWNER.id, '2026-10', FIRST)).toEqual({
                items: [{ budget, spent: uah(6n) }],
                nextCursor: null,
            });
        });

        it('lists the budgets of the owner and the month by category, in pages', async () => {
            const spent = await limit(51, EXPENSE, 500n);
            const earned = await limit(52, INCOME, 900n);
            await limit(53, THEIRS, 100n);
            await limit(54, EXPENSE, 100n, '2026-11');

            const first = await ports.spending.budgetUsage(OWNER.id, '2026-10', {
                ...FIRST,
                limit: 1,
            });
            expect(first.items).toEqual([{ budget: earned, spent: uah(0n) }]);

            const next = pageRequestOf({ limit: 1, cursor: first.nextCursor ?? '' }, ['id']);
            expect(await ports.spending.budgetUsage(OWNER.id, '2026-10', next)).toEqual({
                items: [{ budget: spent, spent: uah(0n) }],
                nextCursor: null,
            });
        });
    });

    describe('statements', () => {
        it('shows the currency of an account to its owner only', async () => {
            expect(await ports.statementAccounts.findAccount(OWNER.id, C.id)).toEqual({
                id: C.id,
                currency: 'USD',
            });
            expect(await ports.statementAccounts.findAccount(OTHER.id, C.id)).toBeNull();
        });

        it('splits an account at the bounds: before `from`, then `from` up to `to`', async () => {
            await spend(31, A, INCOME, 1000n, at('10-01'));
            await spend(32, A, EXPENSE, 300n, at('10-05'));
            await move(42, B, A, 50n, at('10-07'));
            await move(41, A, B, 200n, at('10-07'));
            await spend(33, A, INCOME, 9n, at('10-09'));

            expect(await ports.movements.balanceBefore(A.id, at('10-05'))).toEqual(uah(1000n));
            expect(await ports.movements.movementsBetween(A.id, at('10-05'), at('10-09'))).toEqual([
                {
                    source: 'transaction',
                    sourceId: id(32),
                    occurredAt: at('10-05').toISOString(),
                    amount: uah(-300n),
                },
                {
                    source: 'transfer',
                    sourceId: id(41),
                    occurredAt: at('10-07').toISOString(),
                    amount: uah(-200n),
                },
                {
                    source: 'transfer',
                    sourceId: id(42),
                    occurredAt: at('10-07').toISOString(),
                    amount: uah(50n),
                },
            ]);
        });
    });

    // A row of its own on each bound, from each source of movements.
    describe('statement bounds', () => {
        it('puts a movement at `from` into the period and one at `to` after it', async () => {
            await spend(31, A, INCOME, 1000n, at('10-05'));
            await move(41, A, B, 200n, at('10-05'));
            await move(42, B, A, 50n, at('10-05'));
            await spend(32, A, EXPENSE, 7n, at('10-09'));
            await move(43, A, B, 3n, at('10-09'));
            await move(44, B, A, 1n, at('10-09'));

            expect(await ports.movements.balanceBefore(A.id, at('10-05'))).toEqual(uah(0n));
            const period = await ports.movements.movementsBetween(A.id, at('10-05'), at('10-09'));
            expect(period.map((row) => [row.sourceId, row.amount])).toEqual([
                [id(31), uah(1000n)],
                [id(41), uah(-200n)],
                [id(42), uah(50n)],
            ]);
            expect(await ports.movements.balanceBefore(A.id, at('10-09'))).toEqual(uah(850n));
        });
    });

    describe('idempotency keys', () => {
        const record = {
            key: 'key-1',
            requestHash: 'hash',
            statusCode: 201,
            response: { id: id(31), amount: { amountMinor: '10', currency: 'UAH' } },
        };

        it('returns what was saved under a key, and nothing for an unknown key', async () => {
            expect(await ports.idempotency.find(record.key)).toBeNull();

            await ports.idempotency.save(record);

            expect(await ports.idempotency.find(record.key)).toEqual(record);
        });

        it('refuses a second record under one key and keeps the first', async () => {
            await ports.idempotency.save(record);

            const second = ports.idempotency.save({ ...record, requestHash: 'another' });

            await expect(second).rejects.toBeInstanceOf(ConflictError);
            await expect(second).rejects.toMatchObject({ code: 'idempotency_key_in_use' });
            expect(await ports.idempotency.find(record.key)).toEqual(record);
        });
    });

    describe('transaction runner', () => {
        it('returns the result of the use case, nested runs included', async () => {
            const result = ports.runner.run(async () => {
                await ports.accounts.add(account(15));
                return ports.runner.run(() => ports.accounts.findById(OWNER.id, id(15)));
            });

            await expect(result).resolves.toEqual(account(15));
        });

        it('passes the error of the use case on, and runs the next one', async () => {
            const failure = new ConflictError('some_rule', 'A rule says no');

            await expect(ports.runner.run(() => Promise.reject(failure))).rejects.toBe(failure);
            await expect(ports.runner.run(() => Promise.resolve('next'))).resolves.toBe('next');
        });

        it('lets only one of two use cases spend the same balance', async () => {
            await spend(31, A, INCOME, 100n, at('10-01'));
            const takeSixty = (n: number) =>
                ports.runner.run(async () => {
                    const balance = await ports.balances.balanceOf(A);
                    if (balance.amountMinor < 60n) {
                        return false;
                    }
                    await move(n, A, B, 60n, at('10-02'));
                    return true;
                });

            const done = await Promise.all([takeSixty(41), takeSixty(42)]);

            expect(done.filter(Boolean)).toHaveLength(1);
            expect(await ports.balances.balanceOf(A)).toEqual(uah(40n));
        });
    });
});
