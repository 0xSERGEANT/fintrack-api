import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    type PageBody,
    balanceOf,
    expectProblem,
    openAccount,
    openCategory,
    startApp,
} from './helpers.js';

/** The range of an amount and of a balance: the BIGINT of the database (ADR 0004). */
const MAX = '9223372036854775807';
const MIN = '-9223372036854775808';
const AT = '2026-10-21T10:00:00Z';

describe('T2-AC-1 S3 S6 S7 S9 a balance at the edge of its range', () => {
    let api: Api;
    let income: string;
    let expense: string;

    beforeAll(async () => {
        api = await startApp();
        income = await openCategory(api, 'income');
        expense = await openCategory(api, 'expense');
    });

    afterAll(async () => {
        await api.close();
    });

    const record = (accountId: string, categoryId: string, amountMinor: string) =>
        api.post('/transactions', { accountId, categoryId, amountMinor, occurredAt: AT });

    const transfer = (fromAccountId: string, toAccountId: string, amountMinor: string) =>
        api.post('/transfers', { fromAccountId, toAccountId, amountMinor, occurredAt: AT });

    it('S6 shows the largest balance, and refuses the income that would pass it (409)', async () => {
        const account = await openAccount(api);
        expect((await record(account, income, MAX)).statusCode).toBe(201);

        expectProblem(await record(account, income, '1'), 409, 'balance_out_of_range');

        expect(await balanceOf(api, account)).toBe(MAX);
    });

    it('S6 shows the smallest balance, and refuses the expense that would pass it (409)', async () => {
        const account = await openAccount(api);
        expect((await record(account, expense, MAX)).statusCode).toBe(201);
        expect((await record(account, expense, '1')).statusCode).toBe(201);

        expectProblem(await record(account, expense, '1'), 409, 'balance_out_of_range');

        expect(await balanceOf(api, account)).toBe(MIN);
    });

    it('S3 keeps listing every account after a refused movement', async () => {
        const account = await openAccount(api);
        await record(account, income, MAX);
        await record(account, income, MAX);

        const reply = await api.get('/accounts?limit=100');

        expect(reply.statusCode).toBe(200);
        const page = reply.json<PageBody<{ id: string; balance: { amountMinor: string } }>>();
        expect(page.items.find((item) => item.id === account)?.balance.amountMinor).toBe(MAX);
    });

    it('S7 refuses a transfer into a full account, and out of an empty one at the bottom (409)', async () => {
        const full = await openAccount(api);
        const empty = await openAccount(api);
        const bottom = await openAccount(api);
        await record(full, income, MAX);
        await record(bottom, expense, MAX);
        await record(bottom, expense, '1');

        expectProblem(await transfer(empty, full, '1'), 409, 'balance_out_of_range');
        expectProblem(await transfer(bottom, empty, '1'), 409, 'balance_out_of_range');

        expect(await balanceOf(api, full)).toBe(MAX);
        expect(await balanceOf(api, empty)).toBe('0');
        expect(await balanceOf(api, bottom)).toBe(MIN);
    });

    it('S4 archives nothing that holds the largest balance, and answers 409, not 500', async () => {
        const account = await openAccount(api);
        await record(account, income, MAX);

        expectProblem(
            await api.post(`/accounts/${account}/archive`),
            409,
            'account_balance_not_zero',
        );
    });

    it('S9 shows the statement of an account at the edge', async () => {
        const account = await openAccount(api);
        await record(account, income, MAX);

        const reply = await api.get(
            `/statements?accountId=${account}&from=2026-10-01T00:00:00Z&to=2026-11-01T00:00:00Z`,
        );

        expect(reply.statusCode).toBe(200);
        const body = reply.json<{
            opening: { amountMinor: string };
            closing: { amountMinor: string };
        }>();
        expect(body.opening.amountMinor).toBe('0');
        expect(body.closing.amountMinor).toBe(MAX);
    });
});
