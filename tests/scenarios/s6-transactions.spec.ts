import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    balanceOf,
    expectProblem,
    openAccount,
    openCategory,
    type PageBody,
    startApp,
    tokenOfOtherUser,
} from './helpers.js';

interface TransactionBody {
    id: string;
    accountId: string;
    categoryId: string;
    amount: { amountMinor: string; currency: string };
    occurredAt: string;
    note: string | null;
}

const AT = '2026-10-21T10:00:00Z';

describe('T2-AC-1 S6 transactions', () => {
    let api: Api;
    let account: string;
    let income: string;
    let expense: string;

    beforeAll(async () => {
        api = await startApp();
        account = await openAccount(api, 'UAH');
        income = await openCategory(api, 'income');
        expense = await openCategory(api, 'expense');
    });

    afterAll(async () => {
        await api.close();
    });

    const record = (
        amountMinor: string,
        categoryId: string,
        extra: object = {},
        headers: Record<string, string> = {},
    ) =>
        api.post(
            '/transactions',
            { accountId: account, categoryId, amountMinor, occurredAt: AT, ...extra },
            { headers },
        );

    it('records income: 201 with the amount in the account currency, and the balance rises', async () => {
        const before = BigInt((await balanceOf(api, account)) ?? 'x');

        const reply = await record('125000', income, { note: '  Salary  ' });
        const body = reply.json<TransactionBody>();

        expect(reply.statusCode).toBe(201);
        expect(body).toEqual({
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
            accountId: account,
            categoryId: income,
            amount: { amountMinor: '125000', currency: 'UAH' },
            occurredAt: '2026-10-21T10:00:00.000Z',
            note: 'Salary',
        });
        expect(BigInt((await balanceOf(api, account)) ?? 'x')).toBe(before + 125_000n);
    });

    it('records an expense: the balance falls, and may go below zero', async () => {
        const empty = await openAccount(api, 'UAH');

        const reply = await api.post('/transactions', {
            accountId: empty,
            categoryId: expense,
            amountMinor: '300',
            occurredAt: AT,
        });

        expect(reply.statusCode).toBe(201);
        expect(reply.json<TransactionBody>().note).toBeNull();
        expect(await balanceOf(api, empty)).toBe('-300');
    });

    it('keeps an amount beyond 2^53 exact', async () => {
        const big = await openAccount(api, 'UAH');

        const reply = await api.post('/transactions', {
            accountId: big,
            categoryId: income,
            amountMinor: '9007199254740993',
            occurredAt: AT,
        });

        expect(reply.json<TransactionBody>().amount.amountMinor).toBe('9007199254740993');
        expect(await balanceOf(api, big)).toBe('9007199254740993');
    });

    it.each([
        ['zero', '0'],
        ['a negative amount', '-5'],
        ['a decimal', '12.5'],
        ['an exponent', '1e3'],
        ['a leading zero', '007'],
        ['a number instead of a string', 5],
    ])('answers 400 for %s', async (_name, amountMinor) => {
        const reply = await api.post('/transactions', {
            accountId: account,
            categoryId: income,
            amountMinor,
            occurredAt: AT,
        });

        expectProblem(reply, 400, 'validation_failed');
    });

    it('answers 400 for an amount past the BIGINT range', async () => {
        expectProblem(await record('9223372036854775808', income), 400, 'amount_out_of_range');
    });

    it.each([
        ['an account that is not a UUID', { accountId: 'x' }],
        ['a date without a zone', { occurredAt: '2026-10-21T10:00:00' }],
        ['a note over 500 characters', { note: 'n'.repeat(501) }],
    ])('answers 400 for %s', async (_name, extra) => {
        expectProblem(await record('100', income, extra), 400, 'validation_failed');
    });

    it('answers 404 for an unknown account and an unknown category', async () => {
        const unknown = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

        expectProblem(
            await record('100', income, { accountId: unknown }),
            404,
            'account_not_found',
        );
        expectProblem(await record('100', unknown), 404, 'category_not_found');
    });

    it('answers 404 for the account and the category of another user', async () => {
        const other = await tokenOfOtherUser(api);
        const theirAccount = await openAccount(api, 'UAH', other);
        const theirCategory = await openCategory(api, 'income', other);

        expectProblem(
            await record('100', income, { accountId: theirAccount }),
            404,
            'account_not_found',
        );
        expectProblem(await record('100', theirCategory), 404, 'category_not_found');
    });

    it('answers 409 for an archived account, and records nothing', async () => {
        const closed = await openAccount(api, 'UAH');
        await api.post(`/accounts/${closed}/archive`);

        const reply = await record('100', income, { accountId: closed });

        expectProblem(reply, 409, 'account_archived');
        const page = (await api.get(`/transactions?accountId=${closed}`)).json<
            PageBody<TransactionBody>
        >();
        expect(page.items).toEqual([]);
    });

    it('answers 401 without a token', async () => {
        expectProblem(await api.get('/transactions', { token: null }), 401);
        expectProblem(
            await api.post('/transactions', { accountId: account }, { token: null }),
            401,
        );
    });

    describe('list', () => {
        let own: string;
        let other: string;

        beforeAll(async () => {
            own = await openAccount(api, 'EUR');
            other = await openAccount(api, 'EUR');
            // Five transactions on `own`, two on `other`; two of `own` share one instant.
            const times = [
                '2026-01-05T10:00:00Z',
                '2026-01-04T10:00:00Z',
                '2026-01-03T10:00:00Z',
                '2026-01-03T10:00:00Z',
                '2026-01-01T10:00:00Z',
            ];
            for (const occurredAt of times) {
                await api.post('/transactions', {
                    accountId: own,
                    categoryId: expense,
                    amountMinor: '10',
                    occurredAt,
                });
            }
            for (const occurredAt of ['2026-02-01T00:00:00Z', '2026-02-02T00:00:00Z']) {
                await api.post('/transactions', {
                    accountId: other,
                    categoryId: income,
                    amountMinor: '20',
                    occurredAt,
                });
            }
        });

        const page = async (query: string): Promise<PageBody<TransactionBody>> => {
            const reply = await api.get(`/transactions${query}`);
            expect(reply.statusCode).toBe(200);
            return reply.json<PageBody<TransactionBody>>();
        };

        it('lists newest first, filtered by account', async () => {
            const items = (await page(`?accountId=${own}`)).items;

            expect(items.map((item) => item.occurredAt)).toEqual([
                '2026-01-05T10:00:00.000Z',
                '2026-01-04T10:00:00.000Z',
                '2026-01-03T10:00:00.000Z',
                '2026-01-03T10:00:00.000Z',
                '2026-01-01T10:00:00.000Z',
            ]);
        });

        it('lists the transactions of every account without the filter', async () => {
            const ids = (await page('?limit=100')).items.map((item) => item.accountId);

            expect(ids).toEqual(expect.arrayContaining([own, other]));
        });

        it('walks the pages with the cursor, each transaction once, ties included', async () => {
            const seen: string[] = [];
            let cursor: string | null = null;
            let pages = 0;
            do {
                const query: string =
                    `?accountId=${own}&limit=2` + (cursor === null ? '' : `&cursor=${cursor}`);
                const current = await page(query);
                seen.push(...current.items.map((item) => item.id));
                cursor = current.nextCursor;
                pages += 1;
            } while (cursor !== null);

            expect(pages).toBe(3);
            expect(new Set(seen).size).toBe(5);
        });

        it('shows nothing of the account of another user, nor of an unknown one', async () => {
            const stranger = await tokenOfOtherUser(api);
            const own_ = await api.get(`/transactions?accountId=${own}`, { token: stranger });
            const unknown = await page('?accountId=3fa85f64-5717-4562-b3fc-2c963f66afa6');

            expect(own_.json<PageBody<TransactionBody>>().items).toEqual([]);
            expect(unknown.items).toEqual([]);
        });

        it.each(['limit=0', 'limit=101', 'accountId=nope'])('answers 400 for %s', async (query) => {
            expectProblem(await api.get(`/transactions?${query}`), 400, 'validation_failed');
        });

        it.each([
            'not-a-cursor',
            // A cursor made for another list: one key, where this list has two.
            Buffer.from(JSON.stringify(['3fa85f64-5717-4562-b3fc-2c963f66afa6'])).toString(
                'base64url',
            ),
        ])('answers 400 invalid_cursor for %s', async (cursor) => {
            expectProblem(await api.get(`/transactions?cursor=${cursor}`), 400, 'invalid_cursor');
        });
    });

    describe('Idempotency-Key', () => {
        it('replays the first response for the same key and body, and records once', async () => {
            const fresh = await openAccount(api, 'UAH');
            const send = () =>
                api.post(
                    '/transactions',
                    { accountId: fresh, categoryId: income, amountMinor: '700', occurredAt: AT },
                    { headers: { 'idempotency-key': 'tx-replay-1' } },
                );

            const first = await send();
            const second = await send();

            expect(first.statusCode).toBe(201);
            expect(second.statusCode).toBe(201);
            expect(second.json<TransactionBody>()).toEqual(first.json<TransactionBody>());
            expect(await balanceOf(api, fresh)).toBe('700');
        });

        it('treats the body as the same whatever the order of its fields', async () => {
            const fresh = await openAccount(api, 'UAH');
            const headers = { 'idempotency-key': 'tx-order-1' };
            const a = { accountId: fresh, categoryId: income, amountMinor: '5', occurredAt: AT };
            const b = { occurredAt: AT, amountMinor: '5', categoryId: income, accountId: fresh };

            const first = await api.post('/transactions', a, { headers });
            const second = await api.post('/transactions', b, { headers });

            expect(second.json<TransactionBody>().id).toBe(first.json<TransactionBody>().id);
        });

        it('answers 422 for the same key with another body, and records nothing more', async () => {
            const fresh = await openAccount(api, 'UAH');
            const headers = { 'idempotency-key': 'tx-other-body' };
            await api.post(
                '/transactions',
                { accountId: fresh, categoryId: income, amountMinor: '10', occurredAt: AT },
                { headers },
            );

            const reply = await api.post(
                '/transactions',
                { accountId: fresh, categoryId: income, amountMinor: '11', occurredAt: AT },
                { headers },
            );

            expectProblem(reply, 422, 'idempotency_key_reused');
            expect(await balanceOf(api, fresh)).toBe('10');
        });

        it('creates one record for parallel requests with one key', async () => {
            const fresh = await openAccount(api, 'UAH');
            const send = () =>
                api.post(
                    '/transactions',
                    { accountId: fresh, categoryId: income, amountMinor: '40', occurredAt: AT },
                    { headers: { 'idempotency-key': 'tx-parallel-1' } },
                );

            const replies = await Promise.all(Array.from({ length: 6 }, send));

            expect(new Set(replies.map((reply) => reply.json<TransactionBody>().id)).size).toBe(1);
            expect(await balanceOf(api, fresh)).toBe('40');
        });

        it('does not keep a failed request: the key is free for the corrected one', async () => {
            const closed = await openAccount(api, 'UAH');
            await api.post(`/accounts/${closed}/archive`);
            const headers = { 'idempotency-key': 'tx-retry-after-409' };
            const body = {
                accountId: closed,
                categoryId: income,
                amountMinor: '9',
                occurredAt: AT,
            };
            expectProblem(await api.post('/transactions', body, { headers }), 409);

            const open = await openAccount(api, 'UAH');
            const retry = await api.post(
                '/transactions',
                { ...body, accountId: open },
                { headers },
            );

            expect(retry.statusCode).toBe(201);
            expect(await balanceOf(api, open)).toBe('9');
        });

        it.each(['', ' ', 'with space', 'tab\there', 'k'.repeat(256), 'ключ'])(
            'answers 400 for the key %j',
            async (key) => {
                const reply = await record('1', income, {}, { 'idempotency-key': key });

                expectProblem(reply, 400, 'invalid_idempotency_key');
            },
        );

        it('works without a key: two requests make two transactions', async () => {
            const fresh = await openAccount(api, 'UAH');
            const body = { accountId: fresh, categoryId: income, amountMinor: '3', occurredAt: AT };

            await api.post('/transactions', body);
            await api.post('/transactions', body);

            expect(await balanceOf(api, fresh)).toBe('6');
        });
    });
});
