import { describe, expect, it } from 'vitest';
import {
    MAX_MINOR,
    MIN_MINOR,
    Money,
    type PageRequest,
    requestHash,
} from '../../src/common/domain/index.js';
import { CategoriesService } from '../../src/modules/categories/categories.service.js';
import type { Category } from '../../src/modules/categories/domain/category.js';
import {
    newTransaction,
    type RecordTransactionInput,
    type Transaction,
    toTransactionView,
} from '../../src/modules/transactions/domain/transaction.js';
import type { TransactionFilter } from '../../src/modules/transactions/ports/transaction.repository.js';
import { TransactionsService } from '../../src/modules/transactions/transactions.service.js';
import {
    accountsOver,
    anAccount,
    cursorOf,
    FakeIdempotencyStore,
    RecordingRunner,
    ROW_AT,
    ROW_ID,
    USER,
} from '../support/fake-ports.js';

const SALARY: Category = { id: 'salary', userId: USER, name: 'Salary', kind: 'income' };
const FOOD: Category = { id: 'food', userId: USER, name: 'Food', kind: 'expense' };
const CARD = anAccount('card', { currency: 'USD' });
const INPUT = {
    accountId: 'card',
    categoryId: 'food',
    amountMinor: '1',
    occurredAt: '2026-10-02T10:00:00Z',
};

const STORED: Transaction = {
    id: 't1',
    accountId: 'card',
    categoryId: 'food',
    amount: Money.of(7n, 'USD'),
    occurredAt: new Date('2026-10-02T10:00:00Z'),
    note: 'bread',
};
const SHOWN = {
    id: 't1',
    accountId: 'card',
    categoryId: 'food',
    amount: { amountMinor: '7', currency: 'USD' },
    occurredAt: '2026-10-02T10:00:00.000Z',
    note: 'bread',
};

function transactions(balance = 0n) {
    const runner = new RecordingRunner();
    const store = new FakeIdempotencyStore(runner);
    const added: Transaction[] = [];
    const listed: { userId: string; filter: TransactionFilter; page: PageRequest }[] = [];
    const categories = new CategoriesService(
        {
            list: () => Promise.resolve({ items: [], nextCursor: null }),
            findById: (_userId, id) => {
                runner.record(`findById category ${id}`);
                return Promise.resolve([SALARY, FOOD].find((row) => row.id === id) ?? null);
            },
            add: () => Promise.resolve(),
        },
        runner,
    );
    const service = new TransactionsService(
        accountsOver(runner, [CARD], { card: balance }).service,
        categories,
        {
            add: (row) => {
                runner.record('add transaction');
                added.push(row);
                return Promise.resolve();
            },
            list: (userId, filter, page) => {
                listed.push({ userId, filter, page });
                return Promise.resolve({ items: [STORED], nextCursor: 'next' });
            },
        },
        store,
        runner,
    );
    return { service, runner, store, added, listed };
}

/** Another value for each field; a new field of the body does not compile without one. */
const CHANGED: Record<keyof RecordTransactionInput, string> = {
    accountId: 'other',
    categoryId: 'salary',
    amountMinor: '2',
    occurredAt: '2026-10-02T10:00:01Z',
    note: 'milk',
};

describe('T3-AC-6 transactions', () => {
    it('takes the currency of the account and the time, category and note of the request', () => {
        const input = { ...INPUT, amountMinor: '7', note: 'bread' };

        expect(newTransaction(CARD, input)).toEqual({
            ...STORED,
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        });
    });

    it.each([
        ['absent', undefined],
        ['empty', ''],
    ])('keeps no note when it is %s', (_case, note) => {
        expect(newTransaction(CARD, { ...INPUT, note }).note).toBeNull();
    });

    it('shows a transaction with its amount as text and its time in UTC', () => {
        expect(toTransactionView(STORED)).toEqual(SHOWN);
    });

    it('lists a page of one account, after the time and ID of the cursor', async () => {
        const { service, listed } = transactions();
        const cursor = cursorOf(ROW_AT, ROW_ID);

        const page = await service.list(USER, { limit: 3, cursor, accountId: 'card' });

        expect(listed).toEqual([
            {
                userId: USER,
                filter: { accountId: 'card' },
                page: { limit: 3, after: [ROW_AT, ROW_ID] },
            },
        ]);
        expect(page).toEqual({ items: [SHOWN], nextCursor: 'next' });
    });

    it('looks the key up, then checks, stores and saves the key in one transaction', async () => {
        const { service, runner, added } = transactions();

        const reply = await service.record(USER, INPUT, 'k1');

        expect(runner.calls).toEqual([
            'find key k1',
            'findById card in transaction',
            'findById category food in transaction',
            'balanceOf card in transaction',
            'add transaction in transaction',
            'save key k1 in transaction',
        ]);
        expect(runner.accounts).toEqual([['card']]);
        expect(reply).toEqual({
            statusCode: 201,
            body: {
                ...SHOWN,
                id: added[0]?.id,
                amount: { amountMinor: '1', currency: 'USD' },
                note: null,
            },
        });
    });

    it('adds an income to the balance and takes an expense from it', async () => {
        const record = (balance: bigint, categoryId: string) =>
            transactions(balance).service.record(USER, { ...INPUT, categoryId }, undefined);
        const full = { code: 'balance_out_of_range' };

        await expect(record(MAX_MINOR, 'salary')).rejects.toMatchObject(full);
        await expect(record(MAX_MINOR, 'food')).resolves.toMatchObject({ statusCode: 201 });
        await expect(record(MIN_MINOR, 'food')).rejects.toMatchObject(full);
        await expect(record(MIN_MINOR, 'salary')).resolves.toMatchObject({ statusCode: 201 });
    });

    it('stores nothing for a category that does not exist', async () => {
        const { service, added } = transactions();

        await expect(
            service.record(USER, { ...INPUT, categoryId: 'none' }, undefined),
        ).rejects.toMatchObject({ code: 'category_not_found' });
        expect(added).toEqual([]);
    });

    it('binds the key to this endpoint and body, and records once', async () => {
        const { service, store, added } = transactions();

        const first = await service.record(USER, INPUT, 'key');
        const again = await service.record(USER, INPUT, 'key');

        expect(again).toEqual(first);
        expect(added).toHaveLength(1);
        expect(store.records.get('key')?.requestHash).toBe(
            requestHash('POST /transactions', INPUT),
        );
    });

    it.each(Object.entries(CHANGED))(
        'answers 422 to the key with another %s',
        async (field, to) => {
            const { service, added } = transactions();
            const body = { ...INPUT, note: 'bread' };
            await service.record(USER, body, 'k1');

            await expect(
                service.record(USER, { ...body, [field]: to }, 'k1'),
            ).rejects.toMatchObject({ code: 'idempotency_key_reused' });
            expect(added).toHaveLength(1);
        },
    );
});
