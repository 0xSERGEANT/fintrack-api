import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    balanceOf,
    expectProblem,
    openAccount,
    openCategory,
    startApp,
    tokenOfOtherUser,
} from './helpers.js';

interface Money {
    amountMinor: string;
    currency: string;
}

interface StatementBody {
    accountId: string;
    currency: string;
    from: string;
    to: string;
    opening: Money;
    movements: { source: string; sourceId: string; occurredAt: string; amount: Money }[];
    closing: Money;
}

describe('T2-AC-1 S9 statements', () => {
    let api: Api;
    let income: string;
    let expense: string;
    /** Account A: +1000 (5 Jan), -300 (10 Jan), -200 to B (12 Jan), +50 from B (1 Feb). */
    let a: string;
    let b: string;
    let transferOut: string;
    let transferIn: string;

    beforeAll(async () => {
        api = await startApp();
        income = await openCategory(api, 'income');
        expense = await openCategory(api, 'expense');
        a = await openAccount(api, 'UAH');
        b = await openAccount(api, 'UAH');
        const tx = (categoryId: string, amountMinor: string, occurredAt: string) =>
            api.post('/transactions', { accountId: a, categoryId, amountMinor, occurredAt });
        await tx(income, '1000', '2026-01-05T09:00:00Z');
        await tx(expense, '300', '2026-01-10T09:00:00Z');
        const out = await api.post('/transfers', {
            fromAccountId: a,
            toAccountId: b,
            amountMinor: '200',
            occurredAt: '2026-01-12T09:00:00Z',
        });
        transferOut = out.json<{ id: string }>().id;
        const back = await api.post('/transfers', {
            fromAccountId: b,
            toAccountId: a,
            amountMinor: '50',
            occurredAt: '2026-02-01T00:00:00Z',
        });
        transferIn = back.json<{ id: string }>().id;
    });

    afterAll(async () => {
        await api.close();
    });

    const statement = async (accountId: string, from: string, to: string, token?: string) =>
        api.get(
            `/statements?accountId=${accountId}&from=${from}&to=${to}`,
            token === undefined ? {} : { token },
        );

    const body = async (accountId: string, from: string, to: string) => {
        const reply = await statement(accountId, from, to);
        expect(reply.statusCode).toBe(200);
        return reply.json<StatementBody>();
    };

    it('gives the opening, the movements of the period oldest first, and the closing', async () => {
        const result = await body(a, '2026-01-08T00:00:00Z', '2026-02-01T00:00:00Z');

        expect(result.accountId).toBe(a);
        expect(result.currency).toBe('UAH');
        expect(result.from).toBe('2026-01-08T00:00:00.000Z');
        expect(result.to).toBe('2026-02-01T00:00:00.000Z');
        expect(result.opening).toEqual({ amountMinor: '1000', currency: 'UAH' });
        expect(result.movements.map((m) => [m.source, m.amount.amountMinor])).toEqual([
            ['transaction', '-300'],
            ['transfer', '-200'],
        ]);
        expect(result.movements[1]?.sourceId).toBe(transferOut);
        expect(result.closing).toEqual({ amountMinor: '500', currency: 'UAH' });
    });

    it('takes the period as [from, to): a movement at "from" is in, a movement at "to" is out', async () => {
        const first = await body(a, '2026-01-12T09:00:00Z', '2026-02-01T00:00:00Z');
        const second = await body(a, '2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z');

        expect(first.opening.amountMinor).toBe('700');
        expect(first.movements.map((m) => m.amount.amountMinor)).toEqual(['-200']);
        expect(second.opening.amountMinor).toBe('500');
        expect(second.movements.map((m) => [m.sourceId, m.amount.amountMinor])).toEqual([
            [transferIn, '50'],
        ]);
        expect(second.closing.amountMinor).toBe('550');
    });

    it('chains: the closing of one period is the opening of the next', async () => {
        const one = await body(a, '2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z');
        const two = await body(a, '2026-01-11T00:00:00Z', '2026-03-01T00:00:00Z');

        expect(one.closing).toEqual(two.opening);
    });

    it('closes at the balance of the account when the period covers all its history', async () => {
        const all = await body(a, '2000-01-01T00:00:00Z', '2100-01-01T00:00:00Z');

        expect(all.opening.amountMinor).toBe('0');
        expect(all.closing.amountMinor).toBe(await balanceOf(api, a));
    });

    it('shows the incoming side of a transfer as a positive movement of the other account', async () => {
        const result = await body(b, '2026-01-01T00:00:00Z', '2026-01-31T00:00:00Z');

        expect(result.movements.map((m) => [m.source, m.amount.amountMinor])).toEqual([
            ['transfer', '200'],
        ]);
        expect(result.closing.amountMinor).toBe('200');
    });

    it('orders movements of one instant by their ID, so the order is stable', async () => {
        const c = await openAccount(api, 'UAH');
        for (const amountMinor of ['1', '2', '3']) {
            await api.post('/transactions', {
                accountId: c,
                categoryId: income,
                amountMinor,
                occurredAt: '2026-05-05T05:05:05Z',
            });
        }

        const result = await body(c, '2026-05-01T00:00:00Z', '2026-06-01T00:00:00Z');
        const ids = result.movements.map((m) => m.sourceId);

        expect(ids).toHaveLength(3);
        expect(ids).toEqual([...ids].sort());
    });

    it('answers an empty period with equal opening and closing, and from = to is empty', async () => {
        const quiet = await body(a, '2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z');
        const instant = await body(a, '2026-01-10T09:00:00Z', '2026-01-10T09:00:00Z');

        expect(quiet.movements).toEqual([]);
        expect(quiet.opening).toEqual(quiet.closing);
        expect(instant.movements).toEqual([]);
        expect(instant.opening.amountMinor).toBe('1000');
    });

    it('reads dates with a zone offset as the instants they are', async () => {
        const result = await body(
            a,
            '2026-01-10T11%3A00%3A00%2B02%3A00',
            '2026-01-10T12%3A00%3A00Z',
        );

        expect(result.movements.map((m) => m.amount.amountMinor)).toEqual(['-300']);
    });

    it('still builds the statement of an archived account', async () => {
        const closed = await openAccount(api, 'UAH');
        await api.post('/transactions', {
            accountId: closed,
            categoryId: income,
            amountMinor: '5',
            occurredAt: '2026-01-01T00:00:00Z',
        });
        await api.post('/transactions', {
            accountId: closed,
            categoryId: expense,
            amountMinor: '5',
            occurredAt: '2026-01-02T00:00:00Z',
        });
        await api.post(`/accounts/${closed}/archive`);

        const result = await body(closed, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z');

        expect(result.movements).toHaveLength(2);
        expect(result.closing.amountMinor).toBe('0');
    });

    it('answers 400 when "from" is after "to"', async () => {
        expectProblem(
            await statement(a, '2026-02-01T00:00:00Z', '2026-01-01T00:00:00Z'),
            400,
            'invalid_period',
        );
    });

    it.each([
        [
            'an account that is not a UUID',
            'accountId=x&from=2026-01-01T00:00:00Z&to=2026-02-01T00:00:00Z',
        ],
        ['a missing "to"', `from=2026-01-01T00:00:00Z`],
        ['a date without a zone', 'from=2026-01-01T00:00:00&to=2026-02-01T00:00:00Z'],
        ['a date that is not a date', 'from=yesterday&to=today'],
    ])('answers 400 for %s', async (_name, query) => {
        expectProblem(
            await api.get(
                `/statements?${query.includes('accountId') ? '' : `accountId=${a}&`}${query}`,
            ),
            400,
            'validation_failed',
        );
    });

    it('answers 404 for an unknown account and for the account of another user', async () => {
        const theirs = await openAccount(api, 'UAH', await tokenOfOtherUser(api));

        expectProblem(
            await statement(
                '3fa85f64-5717-4562-b3fc-2c963f66afa6',
                '2026-01-01T00:00:00Z',
                '2026-02-01T00:00:00Z',
            ),
            404,
            'account_not_found',
        );
        expectProblem(
            await statement(theirs, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z'),
            404,
            'account_not_found',
        );
    });

    it('answers 401 without a token', async () => {
        const reply = await api.get(
            `/statements?accountId=${a}&from=2026-01-01T00:00:00Z&to=2026-02-01T00:00:00Z`,
            { token: null },
        );

        expectProblem(reply, 401);
    });
});
