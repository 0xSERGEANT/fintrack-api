import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    expectProblem,
    openAccount,
    openCategory,
    type PageBody,
    startApp,
    tokenOfOtherUser,
} from './helpers.js';

interface BudgetBody {
    id: string;
    categoryId: string;
    month: string;
    limit: { amountMinor: string; currency: string };
}

interface UsageBody {
    categoryId: string;
    month: string;
    limit: { amountMinor: string; currency: string };
    spent: { amountMinor: string; currency: string };
    remaining: { amountMinor: string; currency: string };
}

describe('T2-AC-1 S8 budgets', () => {
    let api: Api;
    let uah: string;
    let usd: string;
    let income: string;

    beforeAll(async () => {
        api = await startApp();
        uah = await openAccount(api, 'UAH');
        usd = await openAccount(api, 'USD');
        income = await openCategory(api, 'income');
    });

    afterAll(async () => {
        await api.close();
    });

    const setBudget = (categoryId: string, limitMinor = '100000', extra: object = {}) =>
        api.put('/budgets', {
            categoryId,
            month: '2026-10',
            limitMinor,
            currency: 'UAH',
            ...extra,
        });

    const spend = (
        accountId: string,
        categoryId: string,
        amountMinor: string,
        occurredAt: string,
    ) => api.post('/transactions', { accountId, categoryId, amountMinor, occurredAt });

    const usage = async (month: string, token?: string): Promise<UsageBody[]> => {
        const reply = await api.get(
            `/budgets/${month}?limit=100`,
            token === undefined ? {} : { token },
        );
        expect(reply.statusCode).toBe(200);
        return reply.json<PageBody<UsageBody>>().items;
    };

    describe('PUT /budgets', () => {
        it('sets the limit of an expense category: 200 with the limit in its currency', async () => {
            const food = await openCategory(api, 'expense');

            const reply = await setBudget(food, '250000');

            expect(reply.statusCode).toBe(200);
            expect(reply.json<BudgetBody>()).toEqual({
                id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
                categoryId: food,
                month: '2026-10',
                limit: { amountMinor: '250000', currency: 'UAH' },
            });
        });

        it('replaces the limit for the same category and month, keeping one budget', async () => {
            const food = await openCategory(api, 'expense');
            const first = (await setBudget(food, '100')).json<BudgetBody>();

            const second = (await setBudget(food, '200')).json<BudgetBody>();

            expect(second.id).toBe(first.id);
            const budgets = (await usage('2026-10')).filter((item) => item.categoryId === food);
            expect(budgets).toHaveLength(1);
            expect(budgets[0]?.limit.amountMinor).toBe('200');
        });

        it('keeps a budget per month for one category', async () => {
            const food = await openCategory(api, 'expense');
            await setBudget(food, '100');
            await api.put('/budgets', {
                categoryId: food,
                month: '2026-11',
                limitMinor: '300',
                currency: 'UAH',
            });

            expect((await usage('2026-10')).map((item) => item.categoryId)).toContain(food);
            expect((await usage('2026-11')).map((item) => item.categoryId)).toContain(food);
        });

        it('answers 404 for an unknown category and for the category of another user', async () => {
            const theirs = await openCategory(api, 'expense', await tokenOfOtherUser(api));

            expectProblem(
                await setBudget('3fa85f64-5717-4562-b3fc-2c963f66afa6'),
                404,
                'category_not_found',
            );
            expectProblem(await setBudget(theirs), 404, 'category_not_found');
        });

        it('answers 409 for an income category, and sets nothing', async () => {
            expectProblem(await setBudget(income), 409, 'category_not_expense');
            expect((await usage('2026-10')).map((item) => item.categoryId)).not.toContain(income);
        });

        it.each([
            ['a month with one digit', { month: '2026-1' }],
            ['month 13', { month: '2026-13' }],
            ['month 00', { month: '2026-00' }],
            ['a zero limit', { limitMinor: '0' }],
            ['a negative limit', { limitMinor: '-5' }],
            ['a decimal limit', { limitMinor: '1.5' }],
            ['a lowercase currency', { currency: 'uah' }],
            ['a currency that ISO 4217 does not have', { currency: 'ZZZ' }],
            ['a category that is not a UUID', { categoryId: 'food' }],
        ])('answers 400 for %s', async (_name, extra) => {
            const food = await openCategory(api, 'expense');

            expectProblem(await setBudget(food, '100', extra), 400, 'validation_failed');
        });

        it('answers 400 when the currency is missing', async () => {
            const food = await openCategory(api, 'expense');

            const reply = await api.put('/budgets', {
                categoryId: food,
                month: '2026-10',
                limitMinor: '100',
            });

            expectProblem(reply, 400, 'validation_failed');
        });

        it('answers 400 for a month that has no end in the supported range', async () => {
            const food = await openCategory(api, 'expense');

            expectProblem(await setBudget(food, '100', { month: '9999-12' }), 400, 'invalid_month');
        });

        it('answers 401 without a token', async () => {
            expectProblem(await api.put('/budgets', {}, { token: null }), 401);
            expectProblem(await api.get('/budgets/2026-10', { token: null }), 401);
        });
    });

    describe('GET /budgets/:month', () => {
        it('answers 200 and an empty page for a month without budgets', async () => {
            const reply = await api.get('/budgets/2020-02');

            expect(reply.statusCode).toBe(200);
            expect(reply.json<PageBody<UsageBody>>()).toEqual({ items: [], nextCursor: null });
        });

        it('shows the limit, what is spent and what remains', async () => {
            const food = await openCategory(api, 'expense');
            await setBudget(food, '100000');
            await spend(uah, food, '30000', '2026-10-05T10:00:00Z');
            await spend(uah, food, '12500', '2026-10-20T10:00:00Z');

            const item = (await usage('2026-10')).find((entry) => entry.categoryId === food);

            expect(item).toEqual({
                categoryId: food,
                month: '2026-10',
                limit: { amountMinor: '100000', currency: 'UAH' },
                spent: { amountMinor: '42500', currency: 'UAH' },
                remaining: { amountMinor: '57500', currency: 'UAH' },
            });
        });

        it('shows spent 0 for a budget without expenses, and a negative remaining once exceeded', async () => {
            const idle = await openCategory(api, 'expense');
            const over = await openCategory(api, 'expense');
            await setBudget(idle, '500');
            await setBudget(over, '500');
            await spend(uah, over, '800', '2026-10-05T10:00:00Z');

            const items = await usage('2026-10');

            expect(items.find((entry) => entry.categoryId === idle)?.spent.amountMinor).toBe('0');
            expect(items.find((entry) => entry.categoryId === idle)?.remaining.amountMinor).toBe(
                '500',
            );
            expect(items.find((entry) => entry.categoryId === over)?.remaining.amountMinor).toBe(
                '-300',
            );
        });

        it('counts the month as [first instant, first instant of the next month) in UTC', async () => {
            const food = await openCategory(api, 'expense');
            await setBudget(food, '1000');
            await spend(uah, food, '1', '2026-09-30T23:59:59Z'); // before: not counted
            await spend(uah, food, '10', '2026-10-01T00:00:00Z'); // first instant: counted
            await spend(uah, food, '100', '2026-10-31T23:59:59.999Z'); // last millisecond: counted
            await spend(uah, food, '1000', '2026-11-01T00:00:00Z'); // next month: not counted
            await spend(uah, food, '10000', '2026-10-31T23:30:00-02:00'); // 01:30 UTC on 1 Nov: not counted

            const item = (await usage('2026-10')).find((entry) => entry.categoryId === food);

            expect(item?.spent.amountMinor).toBe('110');
        });

        it('rolls December over to January of the next year', async () => {
            const food = await openCategory(api, 'expense');
            await api.put('/budgets', {
                categoryId: food,
                month: '2026-12',
                limitMinor: '100',
                currency: 'UAH',
            });
            await spend(uah, food, '7', '2026-12-31T23:59:59Z');
            await spend(uah, food, '90', '2027-01-01T00:00:00Z');

            const item = (await usage('2026-12')).find((entry) => entry.categoryId === food);

            expect(item?.spent.amountMinor).toBe('7');
        });

        it('counts expenses of its own category only, and in the currency of the budget only', async () => {
            const food = await openCategory(api, 'expense');
            const fun = await openCategory(api, 'expense');
            await setBudget(food, '1000');
            await spend(uah, food, '5', '2026-10-05T10:00:00Z');
            await spend(uah, fun, '60', '2026-10-05T10:00:00Z');
            await spend(usd, food, '700', '2026-10-05T10:00:00Z');

            const item = (await usage('2026-10')).find((entry) => entry.categoryId === food);

            expect(item?.spent.amountMinor).toBe('5');
        });

        it('does not count income, nor transfers', async () => {
            const food = await openCategory(api, 'expense');
            await setBudget(food, '1000');
            await spend(uah, income, '999', '2026-10-05T10:00:00Z');
            const other = await openAccount(api, 'UAH');
            await api.post('/transfers', {
                fromAccountId: uah,
                toAccountId: other,
                amountMinor: '400',
                occurredAt: '2026-10-06T10:00:00Z',
            });

            const item = (await usage('2026-10')).find((entry) => entry.categoryId === food);

            expect(item?.spent.amountMinor).toBe('0');
        });

        it('counts an expense on an archived account: its history stays', async () => {
            const food = await openCategory(api, 'expense');
            await setBudget(food, '1000');
            const closed = await openAccount(api, 'UAH');
            await spend(closed, food, '30', '2026-10-05T10:00:00Z');
            await api.post('/transactions', {
                accountId: closed,
                categoryId: income,
                amountMinor: '30',
                occurredAt: '2026-10-06T10:00:00Z',
            });
            await api.post(`/accounts/${closed}/archive`);

            const item = (await usage('2026-10')).find((entry) => entry.categoryId === food);

            expect(item?.spent.amountMinor).toBe('30');
        });

        it('shows a user only their own budgets', async () => {
            const stranger = await tokenOfOtherUser(api);
            const theirs = await openCategory(api, 'expense', stranger);
            await api.put(
                '/budgets',
                { categoryId: theirs, month: '2026-10', limitMinor: '9', currency: 'UAH' },
                { token: stranger },
            );

            expect((await usage('2026-10')).map((item) => item.categoryId)).not.toContain(theirs);
            expect((await usage('2026-10', stranger)).map((item) => item.categoryId)).toEqual([
                theirs,
            ]);
        });

        it('pages the budgets of a month with limit and cursor, each once', async () => {
            const stranger = await tokenOfOtherUser(api);
            for (let index = 0; index < 3; index += 1) {
                const category = await openCategory(api, 'expense', stranger);
                await api.put(
                    '/budgets',
                    { categoryId: category, month: '2026-08', limitMinor: '1', currency: 'UAH' },
                    { token: stranger },
                );
            }

            const first = (await api.get('/budgets/2026-08?limit=2', { token: stranger })).json<
                PageBody<UsageBody>
            >();
            const second = (
                await api.get(`/budgets/2026-08?limit=2&cursor=${first.nextCursor ?? ''}`, {
                    token: stranger,
                })
            ).json<PageBody<UsageBody>>();

            expect(first.items).toHaveLength(2);
            expect(second.items).toHaveLength(1);
            expect(second.nextCursor).toBeNull();
            const ids = [...first.items, ...second.items].map((item) => item.categoryId);
            expect(new Set(ids).size).toBe(3);
            expect(ids).toEqual([...ids].sort());
        });

        it.each(['2026-1', '2026-13', 'october', '2026-10-01'])(
            'answers 400 for the month %s',
            async (month) => {
                expectProblem(await api.get(`/budgets/${month}`), 400, 'validation_failed');
            },
        );

        it('answers 400 for a month past the supported range, and for a bad limit or cursor', async () => {
            expectProblem(await api.get('/budgets/9999-12'), 400, 'invalid_month');
            expectProblem(await api.get('/budgets/2026-10?limit=0'), 400, 'validation_failed');
            expectProblem(await api.get('/budgets/2026-10?cursor=nope'), 400, 'invalid_cursor');
        });
    });
});
