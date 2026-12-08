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

interface TransferBody {
    id: string;
    fromAccountId: string;
    toAccountId: string;
    amount: { amountMinor: string; currency: string };
    occurredAt: string;
}

const AT = '2026-10-21T10:00:00Z';

describe('T2-AC-1 S7 transfers', () => {
    let api: Api;
    let income: string;

    beforeAll(async () => {
        api = await startApp();
        income = await openCategory(api, 'income');
    });

    afterAll(async () => {
        await api.close();
    });

    /** An account holding `amountMinor`. */
    async function funded(amountMinor: string, currency = 'UAH'): Promise<string> {
        const id = await openAccount(api, currency);
        await api.post('/transactions', {
            accountId: id,
            categoryId: income,
            amountMinor,
            occurredAt: AT,
        });
        return id;
    }

    const transfer = (
        fromAccountId: string,
        toAccountId: string,
        amountMinor = '500',
        headers: Record<string, string> = {},
    ) =>
        api.post(
            '/transfers',
            { fromAccountId, toAccountId, amountMinor, occurredAt: AT },
            { headers },
        );

    it('moves money: 201, one amount in the currency, and both balances change', async () => {
        const from = await funded('1000');
        const to = await openAccount(api);

        const reply = await transfer(from, to, '400');

        expect(reply.statusCode).toBe(201);
        expect(reply.json<TransferBody>()).toEqual({
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
            fromAccountId: from,
            toAccountId: to,
            amount: { amountMinor: '400', currency: 'UAH' },
            occurredAt: '2026-10-21T10:00:00.000Z',
        });
        expect(await balanceOf(api, from)).toBe('600');
        expect(await balanceOf(api, to)).toBe('400');
    });

    it('lets the source go below zero, as any balance may', async () => {
        const from = await openAccount(api);
        const to = await openAccount(api);

        expect((await transfer(from, to, '50')).statusCode).toBe(201);
        expect(await balanceOf(api, from)).toBe('-50');
    });

    it.each([
        ['zero', '0'],
        ['a negative amount', '-1'],
        ['a decimal', '1.5'],
    ])('answers 400 for %s', async (_name, amountMinor) => {
        const from = await openAccount(api);
        const to = await openAccount(api);

        expectProblem(await transfer(from, to, amountMinor), 400, 'validation_failed');
    });

    it('answers 400 for the same account on both sides, before reading any account', async () => {
        const unknown = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

        expectProblem(await transfer(unknown, unknown), 400, 'same_account');
    });

    it('answers 400 for two currencies, and moves nothing', async () => {
        const from = await funded('1000', 'UAH');
        const to = await openAccount(api, 'USD');

        expectProblem(await transfer(from, to), 400, 'currency_mismatch');
        expect(await balanceOf(api, from)).toBe('1000');
        expect(await balanceOf(api, to)).toBe('0');
    });

    it('answers 404 for an unknown account on either side', async () => {
        const known = await openAccount(api);
        const unknown = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

        expectProblem(await transfer(unknown, known), 404, 'account_not_found');
        expectProblem(await transfer(known, unknown), 404, 'account_not_found');
    });

    it('answers 404 for an account of another user', async () => {
        const mine = await openAccount(api);
        const theirs = await openAccount(api, 'UAH', await tokenOfOtherUser(api));

        expectProblem(await transfer(mine, theirs), 404, 'account_not_found');
        expectProblem(await transfer(theirs, mine), 404, 'account_not_found');
    });

    it('answers 409 when either account is archived, and moves nothing', async () => {
        const open = await funded('100');
        const closed = await openAccount(api);
        await api.post(`/accounts/${closed}/archive`);

        expectProblem(await transfer(open, closed, '10'), 409, 'account_archived');
        expectProblem(await transfer(closed, open, '10'), 409, 'account_archived');
        expect(await balanceOf(api, open)).toBe('100');
    });

    it('answers 401 without a token', async () => {
        expectProblem(await api.get('/transfers', { token: null }), 401);
        expectProblem(await api.post('/transfers', {}, { token: null }), 401);
    });

    describe('list', () => {
        let stranger: string;

        beforeAll(async () => {
            stranger = await tokenOfOtherUser(api);
            const from = await openAccount(api, 'GBP', stranger);
            const to = await openAccount(api, 'GBP', stranger);
            for (const occurredAt of [
                '2026-03-01T00:00:00Z',
                '2026-03-03T00:00:00Z',
                '2026-03-02T00:00:00Z',
            ]) {
                await api.post(
                    '/transfers',
                    { fromAccountId: from, toAccountId: to, amountMinor: '1', occurredAt },
                    { token: stranger },
                );
            }
        });

        it('lists newest first, a page at a time, and only the own transfers', async () => {
            const first = (await api.get('/transfers?limit=2', { token: stranger })).json<
                PageBody<TransferBody>
            >();
            const second = (
                await api.get(`/transfers?limit=2&cursor=${first.nextCursor ?? ''}`, {
                    token: stranger,
                })
            ).json<PageBody<TransferBody>>();

            expect(first.items.map((item) => item.occurredAt)).toEqual([
                '2026-03-03T00:00:00.000Z',
                '2026-03-02T00:00:00.000Z',
            ]);
            expect(second.items.map((item) => item.occurredAt)).toEqual([
                '2026-03-01T00:00:00.000Z',
            ]);
            expect(second.nextCursor).toBeNull();
            const owners = (await api.get('/transfers?limit=100')).json<PageBody<TransferBody>>();
            expect(owners.items.map((item) => item.amount.currency)).not.toContain('GBP');
        });

        it.each(['limit=0', 'limit=101'])('answers 400 for %s', async (query) => {
            expectProblem(await api.get(`/transfers?${query}`), 400, 'validation_failed');
        });

        it('answers 400 invalid_cursor for a cursor of another list', async () => {
            expectProblem(await api.get('/transfers?cursor=nope'), 400, 'invalid_cursor');
        });
    });

    describe('Idempotency-Key', () => {
        it('replays the first response for the same key and body, and moves money once', async () => {
            const from = await funded('1000');
            const to = await openAccount(api);
            const headers = { 'idempotency-key': 'tr-replay-1' };

            const first = await transfer(from, to, '300', headers);
            const second = await transfer(from, to, '300', headers);

            expect(second.statusCode).toBe(201);
            expect(second.json<TransferBody>()).toEqual(first.json<TransferBody>());
            expect(await balanceOf(api, from)).toBe('700');
            expect(await balanceOf(api, to)).toBe('300');
        });

        it('answers 422 for the same key with another body', async () => {
            const from = await funded('1000');
            const to = await openAccount(api);
            const headers = { 'idempotency-key': 'tr-other-body' };
            await transfer(from, to, '300', headers);

            expectProblem(await transfer(from, to, '301', headers), 422, 'idempotency_key_reused');
            expect(await balanceOf(api, from)).toBe('700');
        });

        it('moves money once for parallel requests with one key', async () => {
            const from = await funded('1000');
            const to = await openAccount(api);
            const headers = { 'idempotency-key': 'tr-parallel-1' };

            const replies = await Promise.all(
                Array.from({ length: 6 }, () => transfer(from, to, '100', headers)),
            );

            expect(new Set(replies.map((reply) => reply.json<TransferBody>().id)).size).toBe(1);
            expect(await balanceOf(api, from)).toBe('900');
        });

        it('keeps a key of a transfer apart from one of a transaction', async () => {
            const from = await funded('1000');
            const to = await openAccount(api);
            const headers = { 'idempotency-key': 'shared-key-1' };
            await transfer(from, to, '10', headers);

            const reply = await api.post(
                '/transactions',
                { accountId: from, categoryId: income, amountMinor: '10', occurredAt: AT },
                { headers },
            );

            expectProblem(reply, 422, 'idempotency_key_reused');
        });
    });
});
