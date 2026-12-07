import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type AccountBody,
    type Api,
    balanceOf,
    expectProblem,
    openAccount as openAccountOf,
    openCategory,
    type PageBody,
    startApp,
    tokenOfOtherUser,
} from './helpers.js';

describe('T2-AC-1 S4 archive account', () => {
    let api: Api;

    beforeAll(async () => {
        api = await startApp();
    });

    afterAll(async () => {
        await api.close();
    });

    async function openAccount(): Promise<string> {
        const reply = await api.post('/accounts', { name: 'Cash', currency: 'UAH' });
        return reply.json<AccountBody>().id;
    }

    async function archivedAt(id: string): Promise<string | null | undefined> {
        const page = (await api.get('/accounts?limit=100')).json<PageBody<AccountBody>>();
        return page.items.find((account) => account.id === id)?.archivedAt;
    }

    it('archives an account with a zero balance: 204 without a body, and it stays listed', async () => {
        const id = await openAccount();

        const reply = await api.post(`/accounts/${id}/archive`);

        expect(reply.statusCode).toBe(204);
        expect(reply.body).toBe('');
        expect(await archivedAt(id)).toEqual(expect.any(String));
    });

    it('answers 204 again when repeated, and keeps the first archive time', async () => {
        const id = await openAccount();
        await api.post(`/accounts/${id}/archive`);
        const first = await archivedAt(id);

        const reply = await api.post(`/accounts/${id}/archive`);

        expect(reply.statusCode).toBe(204);
        expect(await archivedAt(id)).toBe(first);
    });

    it('answers 404 for an unknown account', async () => {
        expectProblem(
            await api.post('/accounts/3fa85f64-5717-4562-b3fc-2c963f66afa6/archive'),
            404,
            'account_not_found',
        );
    });

    it('answers 404 for the account of another user, and leaves it active', async () => {
        const id = await openAccount();

        expectProblem(
            await api.post(`/accounts/${id}/archive`, undefined, {
                token: await tokenOfOtherUser(api),
            }),
            404,
            'account_not_found',
        );
        expect(await archivedAt(id)).toBeNull();
    });

    it('answers 400 for an ID that is not a UUID', async () => {
        expectProblem(await api.post('/accounts/42/archive'), 400, 'validation_failed');
    });

    it('answers 401 without a token', async () => {
        const id = await openAccount();

        expectProblem(await api.post(`/accounts/${id}/archive`, undefined, { token: null }), 401);
        expect(await archivedAt(id)).toBeNull();
    });

    describe('with a balance', () => {
        const AT = '2026-10-21T10:00:00Z';

        async function fund(accountId: string, kind: 'income' | 'expense', amountMinor: string) {
            const categoryId = await openCategory(api, kind);
            const reply = await api.post('/transactions', {
                accountId,
                categoryId,
                amountMinor,
                occurredAt: AT,
            });
            expect(reply.statusCode).toBe(201);
        }

        it('answers 409 for a positive balance, and keeps the account active', async () => {
            const id = await openAccountOf(api);
            await fund(id, 'income', '100');

            expectProblem(
                await api.post(`/accounts/${id}/archive`),
                409,
                'account_balance_not_zero',
            );
            expect(await archivedAt(id)).toBeNull();
        });

        it('answers 409 for a negative balance too', async () => {
            const id = await openAccountOf(api);
            await fund(id, 'expense', '100');

            expectProblem(
                await api.post(`/accounts/${id}/archive`),
                409,
                'account_balance_not_zero',
            );
        });

        it('archives once the balance is back to zero, with its history kept', async () => {
            const id = await openAccountOf(api);
            await fund(id, 'income', '100');
            await fund(id, 'expense', '100');

            expect((await api.post(`/accounts/${id}/archive`)).statusCode).toBe(204);
            const history = await api.get(`/transactions?accountId=${id}`);
            expect(history.json<PageBody<object>>().items).toHaveLength(2);
        });

        it('counts transfers: the source that sent everything archives, the target does not', async () => {
            const from = await openAccountOf(api);
            const to = await openAccountOf(api);
            await fund(from, 'income', '250');
            await api.post('/transfers', {
                fromAccountId: from,
                toAccountId: to,
                amountMinor: '250',
                occurredAt: AT,
            });

            expect(await balanceOf(api, from)).toBe('0');
            expect((await api.post(`/accounts/${from}/archive`)).statusCode).toBe(204);
            expectProblem(
                await api.post(`/accounts/${to}/archive`),
                409,
                'account_balance_not_zero',
            );
        });
    });
});
