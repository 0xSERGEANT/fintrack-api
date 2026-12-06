import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, expectProblem, type PageBody, startApp, tokenOfOtherUser } from './helpers.js';

interface AccountBody {
    id: string;
    name: string;
    currency: string;
    archivedAt: string | null;
    balance: { amountMinor: string; currency: string };
}

describe('T2-AC-1 S3 accounts', () => {
    let api: Api;

    beforeAll(async () => {
        api = await startApp();
    });

    afterAll(async () => {
        await api.close();
    });

    it('lists no accounts of a new user: 200 and an empty page', async () => {
        const reply = await api.get('/accounts');

        expect(reply.statusCode).toBe(200);
        expect(reply.json<PageBody<AccountBody>>()).toEqual({ items: [], nextCursor: null });
    });

    it('creates an account: 201 with a zero balance in its currency, and no owner in the body', async () => {
        const reply = await api.post('/accounts', { name: '  Cash  ', currency: 'UAH' });
        const body = reply.json<AccountBody>();

        expect(reply.statusCode).toBe(201);
        expect(body).toEqual({
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
            name: 'Cash',
            currency: 'UAH',
            archivedAt: null,
            balance: { amountMinor: '0', currency: 'UAH' },
        });
    });

    it('lists the created account with its balance', async () => {
        const created = (
            await api.post('/accounts', { name: 'Card', currency: 'USD' })
        ).json<AccountBody>();

        const page = (await api.get('/accounts')).json<PageBody<AccountBody>>();

        expect(page.items).toContainEqual(created);
    });

    it.each([
        ['an empty name', { name: '', currency: 'UAH' }],
        ['a blank name', { name: '   ', currency: 'UAH' }],
        ['a name over 100 characters', { name: 'x'.repeat(101), currency: 'UAH' }],
        ['a lowercase currency', { name: 'Cash', currency: 'uah' }],
        ['a currency of two letters', { name: 'Cash', currency: 'UA' }],
        ['a missing currency', { name: 'Cash' }],
        ['a number for the name', { name: 5, currency: 'UAH' }],
    ])('answers 400 for %s', async (_name, payload) => {
        const problem = expectProblem(
            await api.post('/accounts', payload),
            400,
            'validation_failed',
        );

        expect(problem.errors?.length).toBeGreaterThan(0);
    });

    it('answers 401 without a token', async () => {
        expectProblem(await api.get('/accounts', { token: null }), 401);
        expectProblem(
            await api.post('/accounts', { name: 'Cash', currency: 'UAH' }, { token: null }),
            401,
        );
    });

    it('shows a user only their own accounts', async () => {
        await api.post('/accounts', { name: 'Mine', currency: 'UAH' });
        const other = await tokenOfOtherUser();

        const page = (await api.get('/accounts', { token: other })).json<PageBody<AccountBody>>();

        expect(page.items).toEqual([]);
    });

    describe('pagination', () => {
        const names = ['A', 'B', 'C', 'D', 'E'];

        beforeAll(async () => {
            // Another user keeps the lists of this block free of the accounts made above.
            for (const name of names) {
                await api.post(
                    '/accounts',
                    { name, currency: 'UAH' },
                    { token: await tokenOfOtherUser() },
                );
            }
        });

        async function page(query: string): Promise<PageBody<AccountBody>> {
            const reply = await api.get(`/accounts${query}`, { token: await tokenOfOtherUser() });
            expect(reply.statusCode).toBe(200);
            return reply.json<PageBody<AccountBody>>();
        }

        it('returns the page size asked for and a cursor while more remain', async () => {
            const first = await page('?limit=2');

            expect(first.items).toHaveLength(2);
            expect(first.nextCursor).toEqual(expect.any(String));
        });

        it('walks every account exactly once, with no cursor on the last page', async () => {
            const seen: string[] = [];
            let cursor: string | null = null;
            let pages = 0;
            do {
                const query: string = cursor === null ? '?limit=2' : `?limit=2&cursor=${cursor}`;
                const current = await page(query);
                seen.push(...current.items.map((account) => account.id));
                cursor = current.nextCursor;
                pages += 1;
            } while (cursor !== null);

            expect(pages).toBe(3);
            expect(seen).toHaveLength(names.length);
            expect(new Set(seen).size).toBe(names.length);
            expect(seen).toEqual([...seen].sort());
        });

        it('gives the last page without a cursor when the limit covers the rest', async () => {
            expect((await page('?limit=5')).nextCursor).toBeNull();
            expect((await page('')).items).toHaveLength(5);
        });

        it.each(['limit=0', 'limit=101', 'limit=abc', 'limit=1.5', 'limit=-1'])(
            'answers 400 for %s',
            async (query) => {
                expectProblem(await api.get(`/accounts?${query}`), 400, 'validation_failed');
            },
        );

        it.each(['not-a-cursor', 'e30', 'WzEsMl0'])(
            'answers 400 invalid_cursor for the cursor %s',
            async (cursor) => {
                expectProblem(await api.get(`/accounts?cursor=${cursor}`), 400, 'invalid_cursor');
            },
        );
    });
});
