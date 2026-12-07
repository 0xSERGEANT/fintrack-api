import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, expectProblem, type PageBody, startApp, tokenOfOtherUser } from './helpers.js';

interface CategoryBody {
    id: string;
    name: string;
    kind: 'income' | 'expense';
}

describe('T2-AC-1 S5 categories', () => {
    let api: Api;

    beforeAll(async () => {
        api = await startApp();
    });

    afterAll(async () => {
        await api.close();
    });

    it('lists no categories of a new user: 200 and an empty page', async () => {
        const reply = await api.get('/categories');

        expect(reply.statusCode).toBe(200);
        expect(reply.json<PageBody<CategoryBody>>()).toEqual({ items: [], nextCursor: null });
    });

    it.each(['income', 'expense'] as const)(
        'creates a %s category: 201 and listed',
        async (kind) => {
            const reply = await api.post('/categories', { name: ` ${kind} one `, kind });
            const body = reply.json<CategoryBody>();

            expect(reply.statusCode).toBe(201);
            expect(body).toEqual({
                id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
                name: `${kind} one`,
                kind,
            });
            const page = (await api.get('/categories')).json<PageBody<CategoryBody>>();
            expect(page.items).toContainEqual(body);
        },
    );

    it.each([
        ['an empty name', { name: '', kind: 'expense' }],
        ['a name over 100 characters', { name: 'x'.repeat(101), kind: 'expense' }],
        ['an unknown kind', { name: 'Food', kind: 'transfer' }],
        ['a missing kind', { name: 'Food' }],
    ])('answers 400 for %s', async (_name, payload) => {
        expectProblem(await api.post('/categories', payload), 400, 'validation_failed');
    });

    it('answers 401 without a token', async () => {
        expectProblem(await api.get('/categories', { token: null }), 401);
        expectProblem(
            await api.post('/categories', { name: 'Food', kind: 'expense' }, { token: null }),
            401,
        );
    });

    it('shows a user only their own categories', async () => {
        await api.post('/categories', { name: 'Mine', kind: 'expense' });

        const page = (await api.get('/categories', { token: await tokenOfOtherUser(api) })).json<
            PageBody<CategoryBody>
        >();

        expect(page.items).toEqual([]);
    });

    it('pages through the categories with limit and cursor, each once', async () => {
        const other = await tokenOfOtherUser(api);
        for (const name of ['A', 'B', 'C']) {
            await api.post('/categories', { name, kind: 'income' }, { token: other });
        }

        const first = (await api.get('/categories?limit=2', { token: other })).json<
            PageBody<CategoryBody>
        >();
        const second = (
            await api.get(`/categories?limit=2&cursor=${first.nextCursor ?? ''}`, { token: other })
        ).json<PageBody<CategoryBody>>();

        expect(first.items).toHaveLength(2);
        expect(second.items).toHaveLength(1);
        expect(second.nextCursor).toBeNull();
        expect(new Set([...first.items, ...second.items].map((category) => category.id)).size).toBe(
            3,
        );
    });

    it('answers 400 for a limit out of range and for a malformed cursor', async () => {
        expectProblem(await api.get('/categories?limit=101'), 400, 'validation_failed');
        expectProblem(await api.get('/categories?cursor=nope'), 400, 'invalid_cursor');
    });
});
