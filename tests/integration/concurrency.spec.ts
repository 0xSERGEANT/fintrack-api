import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    type Api,
    type Reply,
    balanceOf,
    openAccount,
    openCategory,
    startApp,
} from '../scenarios/helpers.js';
import { connect, databaseUrl } from '../support/database.js';

const ROUNDS = 8;
/** A storm of retries takes longer than the 5 s that a test gets by default. */
const STORM_MS = 60_000;
const AT = '2026-10-21T10:00:00Z';

/** What a client may be told while requests race: done, refused by a rule, or "try again". */
const OUTCOMES = new Set([201, 204, 409, 503]);

describe('T2-AC-4 consistency under concurrency', { timeout: STORM_MS }, () => {
    let api: Api;
    let income: string;
    let expense: string;

    beforeAll(async () => {
        api = await startApp({ STORAGE: 'postgres', DATABASE_URL: databaseUrl() });
        income = await openCategory(api, 'income');
        expense = await openCategory(api, 'expense');
    });

    afterAll(async () => {
        await api.close();
    });

    const record = (accountId: string, categoryId: string, amountMinor: string): Promise<Reply> =>
        api.post('/transactions', { accountId, categoryId, amountMinor, occurredAt: AT });

    const transfer = (from: string, to: string, amountMinor: string): Promise<Reply> =>
        api.post('/transfers', {
            fromAccountId: from,
            toAccountId: to,
            amountMinor,
            occurredAt: AT,
        });

    const archive = (id: string): Promise<Reply> => api.post(`/accounts/${id}/archive`);

    async function archivedAt(id: string): Promise<string | null | undefined> {
        const page = (await api.get('/accounts?limit=100')).json<{
            items: { id: string; archivedAt: string | null }[];
        }>();
        return page.items.find((account) => account.id === id)?.archivedAt;
    }

    async function analyze(): Promise<void> {
        const client = await connect();
        try {
            await client.query('ANALYZE');
        } finally {
            await client.end();
        }
    }

    /** The replies that were refused or done, never a crash; the count of the done ones. */
    function done(replies: Reply[]): number {
        for (const reply of replies) {
            expect(OUTCOMES.has(reply.statusCode), `status ${String(reply.statusCode)}`).toBe(true);
        }
        return replies.filter((reply) => reply.statusCode < 300).length;
    }

    it(
        'never archives an account that a movement reaches at the same time',
        async () => {
            for (let round = 0; round < ROUNDS; round += 1) {
                const account = await openAccount(api);

                const [deposit, closing] = await Promise.all([
                    record(account, income, '100'),
                    archive(account),
                ]);

                done([deposit, closing]);
                const archived = (await archivedAt(account)) !== null;
                // Either the deposit is in and the archive was refused, or the account is closed with
                // nothing on it and the deposit was refused: never both done.
                expect(deposit.statusCode === 201 && closing.statusCode === 204).toBe(false);
                if (archived) {
                    expect(await balanceOf(api, account)).toBe('0');
                }
            }
        },
        STORM_MS,
    );

    it('keeps every balance equal to the movements that were done, in a mixed storm', async () => {
        for (let round = 0; round < ROUNDS; round += 1) {
            const from = await openAccount(api);
            const to = await openAccount(api);
            expect((await record(from, income, '1000')).statusCode).toBe(201);
            expect((await record(to, income, '1000')).statusCode).toBe(201);

            const transfers = Array.from({ length: 6 }, () => transfer(from, to, '10'));
            const expenses = Array.from({ length: 6 }, () => record(from, expense, '20'));
            const incomes = Array.from({ length: 4 }, () => record(to, income, '5'));
            const [moved, spent, earned, closedFrom, closedTo] = await Promise.all([
                Promise.all(transfers),
                Promise.all(expenses),
                Promise.all(incomes),
                archive(from),
                archive(to),
            ]);

            const transferred = done(moved);
            const spentTimes = done(spent);
            const earnedTimes = done(earned);
            done([closedFrom, closedTo]);

            // Nothing lost and nothing twice: the balances are exactly what was done.
            expect(await balanceOf(api, from)).toBe(
                String(1000 - 10 * transferred - 20 * spentTimes),
            );
            expect(await balanceOf(api, to)).toBe(
                String(1000 + 10 * transferred + 5 * earnedTimes),
            );
            // No archived account holds a balance.
            for (const id of [from, to]) {
                if ((await archivedAt(id)) !== null) {
                    expect(await balanceOf(api, id)).toBe('0');
                }
            }
        }
    });

    it('commits every kind of write in the storm, not only refuses them', async () => {
        const from = await openAccount(api);
        const to = await openAccount(api);
        expect((await record(from, income, '1000')).statusCode).toBe(201);
        expect((await record(to, income, '1000')).statusCode).toBe(201);

        const [moved, spent, earned] = await Promise.all([
            Promise.all(Array.from({ length: 4 }, () => transfer(from, to, '10'))),
            Promise.all(Array.from({ length: 4 }, () => record(from, expense, '20'))),
            Promise.all(Array.from({ length: 4 }, () => record(to, income, '5'))),
        ]);

        for (const [kind, replies] of [
            ['transfer', moved],
            ['expense', spent],
            ['income', earned],
        ] as const) {
            expect(done(replies), `${kind} commits`).toBeGreaterThan(0);
        }
    });

    it('retries what conflicts: parallel deposits on one account all commit', async () => {
        for (let round = 0; round < ROUNDS; round += 1) {
            const account = await openAccount(api);

            const replies = await Promise.all(
                Array.from({ length: 3 }, () => record(account, income, '7')),
            );

            // With one attempt only, conflicting deposits would answer 503 instead.
            expect(replies.map((reply) => reply.statusCode)).toEqual([201, 201, 201]);
            expect(await balanceOf(api, account)).toBe('21');
        }
    });

    it('does not make writes on different accounts conflict (at most 1 of 100 is 503)', async () => {
        const accounts = await Promise.all(Array.from({ length: 100 }, () => openAccount(api)));
        // What autovacuum does sooner or later: with statistics the planner knows the tables are small.
        await analyze();

        const replies = await Promise.all(
            accounts.map((account, index) =>
                index % 2 === 0 ? archive(account) : record(account, income, '5'),
            ),
        );

        done(replies);
        const refused = replies.filter((reply) => reply.statusCode === 503).length;
        expect(refused).toBeLessThanOrEqual(1);
    });

    it('does not make writes with different Idempotency-Keys conflict (at most 1 of 100 is 503)', async () => {
        const accounts = await Promise.all(Array.from({ length: 100 }, () => openAccount(api)));
        await analyze();

        const replies = await Promise.all(
            accounts.map((accountId, index) =>
                api.post(
                    '/transactions',
                    { accountId, categoryId: income, amountMinor: '5', occurredAt: AT },
                    { headers: { 'idempotency-key': `burst-${String(index)}` } },
                ),
            ),
        );

        done(replies);
        const refused = replies.filter((reply) => reply.statusCode === 503).length;
        expect(refused).toBeLessThanOrEqual(1);
    });
});
