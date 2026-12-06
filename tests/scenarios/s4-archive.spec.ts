import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, expectProblem, type PageBody, startApp, tokenOfOtherUser } from './helpers.js';

interface AccountBody {
    id: string;
    archivedAt: string | null;
}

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
                token: await tokenOfOtherUser(),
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
});
