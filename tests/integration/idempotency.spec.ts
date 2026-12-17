import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    type PageBody,
    type Reply,
    balanceOf,
    expectProblem,
    openAccount,
    openCategory,
    startApp,
    startInstance,
} from '../scenarios/helpers.js';
import { databaseUrl } from '../support/database.js';

const AT = '2026-10-21T10:00:00Z';
const PARALLEL = 6;

describe('T2-AC-5 idempotent POST on a real database', () => {
    let api: Api;
    let account: string;
    let other: string;
    let income: string;

    beforeAll(async () => {
        api = await startApp({ STORAGE: 'postgres', DATABASE_URL: databaseUrl() });
        account = await openAccount(api);
        other = await openAccount(api);
        income = await openCategory(api, 'income');
    });

    afterAll(async () => {
        await api.close();
    });

    const keyed = (key: string): { headers: Record<string, string> } => ({
        headers: { 'idempotency-key': key },
    });

    const deposit = (key: string, amountMinor = '100'): Promise<Reply> =>
        api.post(
            '/transactions',
            { accountId: account, categoryId: income, amountMinor, occurredAt: AT },
            keyed(key),
        );

    const transfer = (key: string, amountMinor = '10'): Promise<Reply> =>
        api.post(
            '/transfers',
            { fromAccountId: account, toAccountId: other, amountMinor, occurredAt: AT },
            keyed(key),
        );

    const count = async (url: string): Promise<number> =>
        (await api.get(url)).json<PageBody<unknown>>().items.length;

    const transactionsOf = (): Promise<number> =>
        count(`/transactions?accountId=${account}&limit=100`);

    describe.each([
        ['POST /transactions', deposit, transactionsOf],
        ['POST /transfers', transfer, () => count('/transfers?limit=100')],
    ])('%s', (_name, post, records) => {
        it('answers a repeat with the first response and keeps one record', async () => {
            const key = randomUUID();
            const before = await records();

            const first = await post(key);
            const again = await post(key);

            expect(first.statusCode).toBe(201);
            expect(again.statusCode).toBe(201);
            expect(again.json()).toEqual(first.json());
            expect(await records()).toBe(before + 1);
        });

        it('keeps one record and one response for parallel repeats', async () => {
            const key = randomUUID();
            const before = await records();

            const replies = await Promise.all(Array.from({ length: PARALLEL }, () => post(key)));

            // Each repeat gets the first response, or 409 while the first is still being made.
            const created = replies.filter((reply) => reply.statusCode === 201);
            for (const reply of replies.filter((candidate) => candidate.statusCode !== 201)) {
                expectProblem(reply, 409, 'idempotency_key_in_use');
            }
            expect(created.length).toBeGreaterThan(0);
            for (const reply of created) {
                expect(reply.json()).toEqual(created[0]?.json());
            }
            expect(await records()).toBe(before + 1);
        });

        it('refuses the same key with another body: 422, and nothing is recorded', async () => {
            const key = randomUUID();
            await post(key, '10');
            const before = await records();

            const reply = await post(key, '11');

            expectProblem(reply, 422, 'idempotency_key_reused');
            expect(await records()).toBe(before);
        });
    });

    it('answers with the first response also when two instances get the key at once', async () => {
        const another = await startInstance({ STORAGE: 'postgres', DATABASE_URL: databaseUrl() });
        const before = await transactionsOf();
        const rounds = 10;

        for (let round = 0; round < rounds; round += 1) {
            const key = randomUUID();
            const body = {
                accountId: account,
                categoryId: income,
                amountMinor: '1',
                occurredAt: AT,
            };
            const [one, two] = await Promise.all([
                api.post('/transactions', body, keyed(key)),
                another.post('/transactions', body, keyed(key)),
            ]);

            expect([one.statusCode, two.statusCode]).toEqual([201, 201]);
            expect(two.json()).toEqual(one.json());
        }
        await another.close();

        expect(await transactionsOf()).toBe(Math.min(before + rounds, 100));
    });

    it('moves the money once, whatever the number of repeats', async () => {
        const key = randomUUID();
        const before = Number(await balanceOf(api, account));

        await Promise.all(Array.from({ length: PARALLEL }, () => deposit(key, '250')));
        await deposit(key, '250');

        expect(Number(await balanceOf(api, account))).toBe(before + 250);
    });
});
